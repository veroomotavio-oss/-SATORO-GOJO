// Mega batch: checklist + approved additions only. Pure logic; nothing sends,
// posts, spends, connects, or claims live verification. Status stays NOT_DONE
// until release gates are verified true (see release-readiness.mjs).
import { sha256Hex } from './capabilities.mjs';
const arr=v=>Array.isArray(v)?v:[];
const rows=v=>arr(v).filter(r=>r&&typeof r==='object');
const num=v=>(typeof v==='number'&&Number.isFinite(v)?v:0);
const str=(v,n=200)=>String(v??'').slice(0,n);
const day=86400000;

// 1 Idempotency key: same action+payload => same key, different => different.
export function idempotencyKey(action='',payload={}){return sha256Hex(str(action,80)+':'+JSON.stringify(payload??{})).slice(0,32);}
export function dedupeByKey(items=[]){const seen=new Set(),out=[];for(const i of rows(items)){const k=i.idempotencyKey||i.id;if(!k||seen.has(k))continue;seen.add(k);out.push(i);}return out;}

// 2 Pagination guard
export function paginate(items=[],page=1,perPage=20){const list=arr(items);const pp=Math.min(100,Math.max(1,Math.floor(num(perPage))||20));const pages=Math.max(1,Math.ceil(list.length/pp));const p=Math.min(pages,Math.max(1,Math.floor(num(page))||1));return{items:list.slice((p-1)*pp,p*pp),page:p,perPage:pp,pages,total:list.length,hasNext:p<pages};}

// 3 Input validation (Kenya phone, email, KES amount, username)
export function validateContact(c={}){const errors=[];const phone=str(c.phone,30).replace(/[\s-]/g,'');if(phone&&!/^(\+254|0)[17]\d{8}$/.test(phone))errors.push('phone_ke_invalid');const email=str(c.email,120);if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))errors.push('email_invalid');if(c.amountKes!==undefined&&!(num(c.amountKes)>0))errors.push('amount_must_be_positive');const u=str(c.username,40);if(u&&!/^[a-zA-Z0-9._]{1,30}$/.test(u))errors.push('username_invalid');return{ok:errors.length===0,errors};}

// 4 Money: deposit split, balance, no negative, rounding up deposit
export function moneySplit(totalKes=0,depositPct=50){const total=Math.max(0,Math.round(num(totalKes)));const pct=Math.min(100,Math.max(0,num(depositPct)));const deposit=Math.ceil(total*pct/100);return{totalKes:total,depositKes:deposit,balanceKes:total-deposit,currency:'KES',collectBeforeWork:deposit>0};}

// 5 Calendar conflict
export function calendarConflicts(events=[],candidate={}){const s=new Date(candidate.start).getTime(),e=new Date(candidate.end).getTime();if(!(e>s))return{ok:false,reason:'bad_range',conflicts:[]};const conflicts=rows(events).filter(ev=>{const a=new Date(ev.start).getTime(),b=new Date(ev.end).getTime();return b>s&&a<e;}).map(ev=>str(ev.title||ev.id,80));return{ok:conflicts.length===0,conflicts,needsOwnerConfirm:conflicts.length>0};}

// 6 Follow-up schedule: day3 once, stop on reply/opt-out/limit
export function followUpPlan(lead={},now=Date.now()){if(lead.replied||lead.optedOut||lead.stage==='lost')return{due:false,reason:'closed_or_replied'};if(num(lead.followUpsSent)>=1)return{due:false,reason:'one_follow_up_only'};const sent=lead.firstSentAt?new Date(lead.firstSentAt).getTime():null;if(!sent)return{due:false,reason:'not_sent_yet'};return{due:now>=sent+3*day,dueAt:new Date(sent+3*day).toISOString(),template:'day3_satoro',needsApproval:true};}

// 7 Content compliance: no fake claims/guarantees/bots
export function contentCheck(text=''){const t=str(text,2000).toLowerCase();const flags=[];for(const [k,p] of [['guarantee',/guarantee|100%|risk.?free/],['fake_earnings',/made \$|earned kes|passive income guaranteed/],['bots',/buy followers|fake views|bot/],['spam',/dm everyone|mass dm/]])if(p.test(t))flags.push(k);return{ok:flags.length===0,flags,needsOwnerApproval:true};}

// 8 Inventory reorder
export function reorderPlan(item={}){const stock=Math.max(0,num(item.stock)),daily=Math.max(0,num(item.dailySales)),lead=Math.max(0,num(item.leadDays));const cover=daily>0?stock/daily:Infinity;const reorderPoint=Math.ceil(daily*lead);return{stock,daysCover:cover===Infinity?null:Math.round(cover*10)/10,reorderPoint,shouldReorder:daily>0&&stock<=reorderPoint,orderQty:Math.max(0,reorderPoint*2-stock),spendsMoney:false,needsOwnerApproval:true};}

// 9 Invoice aging
export function invoiceAging(invoices=[],now=Date.now()){const buckets={current:0,d1_30:0,d31_60:0,over60:0};let unpaidKes=0;for(const i of rows(invoices)){if(i.status==='paid')continue;const amt=Math.max(0,num(i.amountKes));unpaidKes+=amt;const due=i.dueAt?new Date(i.dueAt).getTime():now;const overdue=Math.floor((now-due)/day);if(overdue<=0)buckets.current+=amt;else if(overdue<=30)buckets.d1_30+=amt;else if(overdue<=60)buckets.d31_60+=amt;else buckets.over60+=amt;}return{buckets,unpaidKes,verifiedRevenue:false};}

// 10 CRM dedupe by username/phone normalized
export function crmDedupe(leads=[]){const seen=new Map(),dupes=[];for(const l of rows(leads)){const key=(str(l.username,40).toLowerCase().replace(/^@/,'')||str(l.phone,30).replace(/\D/g,''));if(!key)continue;if(seen.has(key))dupes.push(key);else seen.set(key,l);}return{unique:[...seen.values()],duplicateKeys:dupes};}

// 11 Search records (local only)
export function searchRecords(records=[],query=''){const q=str(query,80).toLowerCase().trim();if(!q)return[];return rows(records).filter(r=>JSON.stringify(r).toLowerCase().includes(q)).slice(0,50);}

// 12 Permission matrix: owner vs staff vs customer portal
export function canDo(role='',action=''){const matrix={owner:['*'],staff:['view','draft','update_task'],customer:['view_own','book','message']};const allowed=matrix[role]||[];return{allowed:allowed.includes('*')||allowed.includes(action),role,action,needsOwnerApproval:!allowed.includes('*')&&['send','post','spend','merge','deploy','delete'].includes(action)};}

// 13 Offline queue: queue when offline, flush order, no external exec claim
export function offlineQueue(items=[],online=false){const q=rows(items).filter(i=>i.status==='queued');return{online:online===true,queued:q.length,flushOrder:online?q.map(i=>i.id):[],executed:false,note:online?'Ready to flush with approval receipts.':'Offline: queued locally, nothing sent.'};}

// 14 Error classification / retry policy
export function errorPolicy(err={}){const code=num(err.status);if(code===429)return{retry:false,reason:'rate_limit_stop',waitUntil:'limit_reset'};if(code===401||code===403)return{retry:false,reason:'auth_or_permission',needsOwner:true};if(code>=500)return{retry:true,maxAttempts:3,backoff:'exponential'};return{retry:false,reason:'client_error'};}

// 15 Health aggregate from real checks only
export function healthSummary(checks={}){const names=['backend','cloud','ai','worker','integrations','apk'];const states={};for(const n of names)states[n]=checks[n]===true?'verified':checks[n]===false?'not_configured':'unverified';const verified=names.filter(n=>states[n]==='verified').length;return{states,verified,total:names.length,status:verified===names.length?'READY_FOR_OWNER_REVIEW':'NOT_DONE'};}

// 16 Consent / data deletion request guard
export function consentGuard(record={},action=''){if(action==='contact'&&record.optedOut===true)return{ok:false,reason:'opted_out'};if(action==='delete')return{ok:false,reason:'owner_confirm_required',needsOwnerConfirm:true};if(action==='export')return{ok:true,ownerControlled:true,includesSecrets:false};return{ok:true};}

// 17 Fraud flags before paying supplier/client
export function fraudCheck(party={}){const flags=[];if(party.asksGiftCard)flags.push('gift_card_payment');if(party.noWrittenQuote)flags.push('no_written_quote');if(party.pressureToPayNow)flags.push('pressure');if(party.priceTooGood)flags.push('too_good_to_be_true');if(party.noBusinessIdentity)flags.push('no_identity');return{risk:flags.length>=2?'high':flags.length===1?'medium':'low',flags,payAllowed:flags.length===0,needsOwnerApproval:true};}

// 18 AI/API cost budget guard (free-first)
export function costGuard(usage={},budget={}){const spent=Math.max(0,num(usage.spentKes)),limit=Math.max(0,num(budget.limitKes));return{spentKes:spent,limitKes:limit,remainingKes:Math.max(0,limit-spent),overBudget:limit>0&&spent>=limit,freeFirst:true,paidNeedsOwnerApproval:true};}

// 19 Daily platform limits (observed Instagram: 20 DM, 10 follows)
export function platformBudget(used={}){const dm=Math.max(0,num(used.dmSent)),fol=Math.max(0,num(used.follows));return{dmRemaining:Math.max(0,20-dm),followsRemaining:Math.max(0,10-fol),stopDm:dm>=20,stopFollows:fol>=10,bypassAllowed:false};}

// 20 Release gate aggregate (never DONE on partial)
export function megaSummary(){return{modules:20,externalActionsExecuted:false,integrationsConnected:false,status:'NOT_DONE',note:'Pure logic verified by tests; live gates still owner/integration dependent.'};}
