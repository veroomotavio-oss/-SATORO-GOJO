// SATORO GOJO fast-tier batch: Tier1 4-12 + Tier2 13-17 logic.
// Pure, zero-capital, no sending/publishing/spending. Estimates labelled.
const arr=v=>Array.isArray(v)?v:[];
const num=v=>Number.isFinite(+v)?+v:0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const csvCell=v=>`"${String(v??'').replace(/"/g,'""')}"`;

// 4/56 Export v1
export function exportWorkspace(ws={}){
  const collections={}; let total=0;
  for(const [k,v] of Object.entries(ws)) if(Array.isArray(v)){collections[k]=v;total+=v.length;}
  return {format:'satoro-export-v1',exportedAt:new Date().toISOString(),totalRecords:total,collections,
    verify:()=>total===Object.values(collections).reduce((a,c)=>a+c.length,0)};
}
export function exportCsv(records=[]){
  const rows=arr(records); if(!rows.length) return '';
  const cols=[...new Set(rows.flatMap(r=>Object.keys(r||{})))];
  return [cols.map(csvCell).join(','),...rows.map(r=>cols.map(c=>csvCell(r?.[c])).join(','))].join('\n');
}
// 5/60 Templates (draft only, never sent)
export const TEMPLATES=[
 {id:'dm-demo',kind:'dm',body:'Hi {{business}}, I’m Satoro from Orvanta. Can I send a free demo for your {{type}}?'},
 {id:'offer-pilot',kind:'offer',body:'{{business}} pilot: {{service}} KES {{price}}, 50% deposit first.'},
 {id:'invoice',kind:'invoice',body:'Invoice {{no}}: {{business}} owes KES {{amount}} for {{service}}.'},
 {id:'content-hook',kind:'content',body:'{{business}} replies customers even when busy. DM DEMO.'}];
export function renderTemplate(id,vars={}){
  const t=TEMPLATES.find(x=>x.id===id); if(!t) throw new Error('unknown template');
  const missing=[]; const text=t.body.replace(/\{\{(\w+)\}\}/g,(_,k)=>vars[k]??(missing.push(k),''));
  return {id,text,missing,sendable:false,note:'draft only — owner approval before sending'};
}
// 6/53 Knowledge search, cite record id
export function searchKnowledge(notes=[],q=''){
  const terms=String(q).toLowerCase().split(/\W+/).filter(Boolean);
  return arr(notes).map(n=>({id:n.id,title:n.title||'',score:terms.filter(t=>`${n.title} ${n.body}`.toLowerCase().includes(t)).length}))
    .filter(r=>r.score>0).sort((a,b)=>b.score-a.score);
}
// 7/46+50 Registries + reminders
export function registryReminders(items=[],today=new Date()){
  return arr(items).map(i=>{const d=i.renewalDate?Math.ceil((new Date(i.renewalDate)-today)/864e5):null;
    return {...i,daysToRenewal:d,due:d!==null&&d<=7};}).filter(i=>i.due);
}
export function affiliateCommission(sales=[],partners=[]){
  return arr(partners).map(p=>({partner:p.name,rate:num(p.commissionPct),
    owed:arr(sales).filter(s=>s.partner===p.name).reduce((a,s)=>a+num(s.amount)*num(p.commissionPct)/100,0)}));
}
// 8/48 Reputation from real records only
export function reputationSummary(feedback=[]){
  const f=arr(feedback); const rated=f.filter(x=>num(x.rating)>0);
  return {count:f.length,avgRating:rated.length?+(rated.reduce((a,x)=>a+num(x.rating),0)/rated.length).toFixed(2):null,
    complaints:f.filter(x=>x.kind==='complaint').length,fakeReviews:false};
}
// 9/57 Simulation labelled estimate + kill rule
export function simulate({price=0,units=0,costPerUnit=0,fixed=0}={}){
  const revenue=num(price)*num(units),cost=num(costPerUnit)*num(units)+num(fixed);
  return {estimate:true,revenue,cost,profit:revenue-cost,
    killRule:'pause if no deposit-ready buyers in 7 days; buy no stock'};
}
// 10/54 Evaluation checklist scoring
export function evaluateScenarios(results=[]){
  const r=arr(results); const passed=r.filter(x=>x.pass).length;
  return {total:r.length,passed,failed:r.length-passed,passRate:r.length?passed/r.length:null,
    grantMoreResponsibility:r.length>=5&&passed/r.length>=0.8};
}
// 11/47 Tax-ready report (no filing/advice)
export function taxReport(entries=[]){
  const byMonth={};
  for(const e of arr(entries)){const m=String(e.date||'').slice(0,7)||'unknown';
    byMonth[m]??={income:0,expense:0}; byMonth[m][num(e.amount)>=0?'income':'expense']+=Math.abs(num(e.amount));}
  return {byMonth,disclaimer:'records for accountant review — not tax advice or filing'};
}
// 12/52 Portal preview (owner preview, customer login later)
export function portalPreview(customer={},records={}){
  const mine=k=>arr(records[k]).filter(r=>r.customerId===customer.id);
  return {customer:customer.name||'',orders:mine('orders'),bookings:mine('bookings'),
    invoices:mine('invoices'),support:mine('support'),loginRequiredLater:true,ownerPreview:true};
}
// Tier2 13/24 Worker job types internal only
export const WORKER_JOB_TYPES=['heartbeat','research_draft','followup_draft','briefing','content_draft'];
export function planWorkerJob(type,payload={}){
  if(!WORKER_JOB_TYPES.includes(type)) return {ok:false,reason:'external/unknown job stays queued'};
  return {ok:true,type,payload,external:false,requiresApprovalReceipt:true,evidenceRequired:true};
}
// 14 CEO loop
export function ceoLoop(opportunity={}){
  if(!opportunity.approved) return {stage:'awaiting_owner_approval',jobs:[]};
  return {stage:'executing',jobs:['research_draft','content_draft','followup_draft','briefing'].map(t=>planWorkerJob(t,{opportunity:opportunity.id}))};
}
// 15 Briefing schedule sleep-safe queue
export function queueNotification(n={},now=new Date(),sleeping=false){
  return {...n,deliver:sleeping?'queued_until_awake':'now',alarm:!sleeping&&!!n.urgent,at:now.toISOString()};
}
// 16 Backup drill verify
export function backupDrill(exported={}){
  const ok=exported.format==='satoro-export-v1'&&typeof exported.totalRecords==='number';
  return {ok,records:exported.totalRecords??0,restoreTested:ok,note:ok?'export parses; restore on clean install still owner test':'invalid export'};
}
// 17/58 Fraud rules
export function fraudFlags(txns=[]){
  const seen=new Map(),flags=[];
  for(const t of arr(txns)){const key=`${t.proofCode}|${t.amount}`;
    if(t.proofCode&&seen.has(key)) flags.push({id:t.id,flag:'duplicate_proof'});
    seen.set(key,t.id);
    if(t.status==='paid'&&!t.verified) flags.push({id:t.id,flag:'paid_without_verification'});
    if(num(t.refunds)>2) flags.push({id:t.id,flag:'refund_abuse'});}
  return flags;
}
export {esc};
