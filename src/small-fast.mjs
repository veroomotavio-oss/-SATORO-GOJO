// SATORO GOJO small-fast batch: remaining easy wiring logic.
// Pure, zero-capital, no sending/publishing/spending/deploying.
// Hard owner/external items stay listed, never marked done here.
const arr=v=>Array.isArray(v)?v:[];
const num=v=>Number.isFinite(+v)?+v:0;

// Hard items only Otavio / external accounts can finish. Fast-first order.
export const HARD_OWNER_STEPS=[
 {id:'deploy-latest',label:'Deploy latest main on Render (web + backend)',minutes:5,owner:true,blocks:['live-batch-a','live-core23','live-fast-tier']},
 {id:'supabase-redirect',label:'Supabase Auth site URL localhost:3000 -> https://satoro-gojo-web.onrender.com',minutes:5,owner:true,blocks:['email-confirm-reset']},
 {id:'payment-details',label:'Render payment env: MPESA_TILL_NUMBER or MPESA_PAYBILL_NUMBER, PAYPAL_ME_LINK, BANK_NAME, BANK_ACCOUNT_NUMBER, GOOGLE_PAY_MERCHANT_NAME=Orvanta',minutes:10,owner:true,blocks:['test-payment']},
 {id:'test-payment',label:'One small real test payment + proof verified against statement',minutes:15,owner:true,blocks:['payments-done']},
 {id:'brave-decision',label:'Brave Search key / pricing decision (live research stays hypothesis-only without it)',minutes:10,owner:true,blocks:['live-discovery','intelligence']},
 {id:'apk-build',label:'Run Build SATORO GOJO Android APK workflow (EXPO_TOKEN already added)',minutes:10,owner:true,blocks:['tecno-test']},
 {id:'tecno-test',label:'Install APK on TECNO KI5q: login, swipe, project/task, AI chat, voice, sync',minutes:20,owner:true,blocks:['android-done']},
 {id:'requirements-34-45',label:'Send requirements 34-45 (never supplied; 1-33 and 46-60 tracked)',minutes:5,owner:true,blocks:['full-1-60']},
 {id:'meta-whatsapp',label:'Meta item 8 + WhatsApp item 9 — SKIPPED by owner, reopen only if he asks',minutes:60,owner:true,skipped:true,blocks:['official-publish','whatsapp-api']},
 {id:'domain-hosting-email',label:'Domain/hosting/business email — spend decision after first client money',minutes:30,owner:true,spend:true,blocks:['publish-websites']},
 {id:'payment-processor',label:'Google Pay production processor (Stripe/PayPal Business) after first client money',minutes:60,owner:true,spend:true,blocks:['google-pay-live']},
 {id:'legal-tax-review',label:'Legal/tax review for real trading',minutes:60,owner:true,spend:true,blocks:['legal-done']},
 {id:'phone-call-service',label:'Real phone-call service (paid) after first profit',minutes:30,owner:true,spend:true,blocks:['voice-call']}];

// Fast-first next actions: unfinished, unskipped, shortest first.
export function nextActions(doneIds=[],steps=HARD_OWNER_STEPS){
  const done=new Set(arr(doneIds));
  return arr(steps).filter(s=>!done.has(s.id)&&!s.skipped)
    .sort((a,b)=>num(a.minutes)-num(b.minutes))
    .map(s=>({...s,needsOwner:!!s.owner,spend:!!s.spend}));
}

// Honest readiness: never DONE while any blocker remains.
export function readiness(checks={}){
  const entries=Object.entries(checks||{});
  const passed=entries.filter(([,v])=>v===true).map(([k])=>k);
  const blockers=entries.filter(([,v])=>v!==true).map(([k])=>k);
  return {total:entries.length,passed:passed.length,blockers,
    pct:entries.length?Math.round(passed.length/entries.length*100):0,
    status:blockers.length?'NOT DONE':'DONE'};
}

// Sleep-safe digest: dedupe by id, hold everything while sleeping.
export function notificationDigest(items=[],{sleeping=false,seenIds=[]}={}){
  const seen=new Set(arr(seenIds)); const fresh=[];
  for(const n of arr(items)){ if(n?.id&&!seen.has(n.id)){seen.add(n.id);fresh.push(n);} }
  const urgent=fresh.filter(n=>n.kind==='money'||n.kind==='approval'||n.kind==='failure');
  return {fresh,urgent,deliverNow:sleeping?[]:fresh,held:sleeping?fresh:[],
    alarm:false,note:sleeping?'held silently until owner awake — no alarms while sleeping':'deliver in chat, no alarm unless owner asked'};
}

// Export manifest verify: counts must match, simple checksum for tamper spot-check.
export function exportManifest(collections={}){
  const counts={}; let total=0;
  for(const [k,v] of Object.entries(collections||{})) if(Array.isArray(v)){counts[k]=v.length;total+=v.length;}
  const seed=Object.entries(counts).sort().map(([k,c])=>`${k}:${c}`).join('|');
  let hash=0; for(const ch of seed) hash=(hash*31+ch.charCodeAt(0))>>>0;
  return {counts,total,checksum:hash.toString(16),
    verify:(m)=>!!m&&m.total===total&&m.checksum===hash.toString(16)};
}

// Stale doc check: flag docs not reviewed within maxAgeDays.
export function staleDocs(docs=[],today=new Date(),maxAgeDays=7){
  return arr(docs).map(d=>{
    const age=d.reviewedAt?Math.floor((today-new Date(d.reviewedAt))/864e5):null;
    return {...d,ageDays:age,stale:age===null||age>maxAgeDays};
  }).filter(d=>d.stale);
}

// One-line command summary from real records only.
export function commandSummary({projects=[],tasks=[],leads=[],entries=[],approvals=[]}={}){
  const open=arr(tasks).filter(t=>t.status!=='done').length;
  const money=arr(entries).reduce((a,e)=>a+num(e.amount),0);
  return {projects:arr(projects).length,openTasks:open,leads:arr(leads).length,
    netRecorded:money,pendingApprovals:arr(approvals).filter(a=>a.status==='pending').length,
    fakeNumbers:false,note:'recorded data only — not verified revenue'};
}
