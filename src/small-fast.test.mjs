import test from 'node:test';
import assert from 'node:assert/strict';
import {HARD_OWNER_STEPS,nextActions,readiness,notificationDigest,exportManifest,staleDocs,commandSummary} from './small-fast.mjs';

test('hard steps list owner/external only, meta skipped',()=>{
  assert.ok(HARD_OWNER_STEPS.length>=10);
  assert.ok(HARD_OWNER_STEPS.every(s=>s.owner));
  assert.equal(HARD_OWNER_STEPS.find(s=>s.id==='meta-whatsapp').skipped,true);
});
test('nextActions fast-first, excludes done and skipped',()=>{
  const n=nextActions(['deploy-latest']);
  assert.ok(!n.some(s=>s.id==='deploy-latest'));
  assert.ok(!n.some(s=>s.id==='meta-whatsapp'));
  assert.ok(n[0].minutes<=n[1].minutes);
});
test('readiness never DONE with blockers',()=>{
  assert.equal(readiness({login:true,apk:false}).status,'NOT DONE');
  assert.deepEqual(readiness({login:true,apk:false}).blockers,['apk']);
  assert.equal(readiness({login:true}).status,'DONE');
  assert.equal(readiness({}).status,'DONE');
});
test('digest holds while sleeping, dedupes, no alarm',()=>{
  const items=[{id:'1',kind:'money'},{id:'1',kind:'money'},{id:'2',kind:'info'}];
  const held=notificationDigest(items,{sleeping:true});
  assert.equal(held.fresh.length,2); assert.equal(held.deliverNow.length,0);
  assert.equal(held.held.length,2); assert.equal(held.alarm,false);
  const awake=notificationDigest(items,{seenIds:['2']});
  assert.equal(awake.deliverNow.length,1); assert.equal(awake.urgent.length,1);
});
test('export manifest counts and verify',()=>{
  const m=exportManifest({leads:[{},{}],tasks:[{}],junk:'x'});
  assert.equal(m.total,3); assert.equal(m.counts.leads,2);
  assert.equal(m.verify(m),true); assert.equal(m.verify({total:3,checksum:'no'}),false);
});
test('stale docs flagged',()=>{
  const s=staleDocs([{path:'a',reviewedAt:'2026-12-24'},{path:'b',reviewedAt:'2026-12-01'},{path:'c'}],new Date('2026-12-24'));
  assert.deepEqual(s.map(d=>d.path),['b','c']);
});
test('command summary real records only',()=>{
  const c=commandSummary({projects:[{}],tasks:[{status:'open'},{status:'done'}],leads:[{},{}],entries:[{amount:500},{amount:-200}],approvals:[{status:'pending'}]});
  assert.deepEqual([c.projects,c.openTasks,c.leads,c.netRecorded,c.pendingApprovals],[1,1,2,300,1]);
  assert.equal(c.fakeNumbers,false);
});
