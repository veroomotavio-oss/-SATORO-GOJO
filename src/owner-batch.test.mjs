import test from 'node:test';
import assert from 'node:assert/strict';
import { sleepAwareAlert, approvalQueue, auditAppend, auditVerify, exportGuard, importGuard, leadScore, dealDeskDraft, taskTransition, briefingReport, ownerBatchSummary } from './owner-batch.mjs';

test('no alarm while sleeping, queued silently', () => {
  const r = sleepAwareAlert({ type: 'approval_needed', summary: 'GitHub push' }, { sleeping: true });
  assert.equal(r.alarm, false); assert.equal(r.queuedSilently, true); assert.equal(r.voiceNote, false);
});
test('alarm when awake for urgent, none for routine', () => {
  assert.equal(sleepAwareAlert({ type: 'business_reply' }, {}).alarm, true);
  assert.equal(sleepAwareAlert({ type: 'routine' }, {}).alarm, false);
  assert.equal(sleepAwareAlert({ type: 'deal_ready' }, { quietHours: true }).alarm, false);
});
test('approval queue dedupes, money first, expired flagged, never auto', () => {
  const q = approvalQueue([
    { id: 'a', kind: 'post', status: 'Pending' }, { id: 'a', kind: 'post', status: 'Pending' },
    { id: 'b', kind: 'payment', status: 'Pending', moneyKes: 7500 },
    { id: 'c', kind: 'send', status: 'Approved' },
    { id: 'd', kind: 'send', status: 'Pending', expiresAt: '2020-01-01T00:00:00Z' },
  ]);
  assert.equal(q.count, 3); assert.equal(q.queue[0].id, 'b'); assert.equal(q.expiredCount, 1);
  assert.ok(q.queue.every(i => i.autoApproved === false && i.decision === 'basic_yes_no'));
});
test('audit chain verifies and detects tamper', () => {
  let chain = auditAppend([], { action: 'dm_sent', detail: '20 sent', at: '2026-12-24T10:00:00Z' });
  chain = auditAppend(chain, { action: 'approval', detail: 'owner yes', at: '2026-12-24T10:05:00Z' });
  assert.deepEqual(auditVerify(chain), { valid: true, entries: 2 });
  const bad = chain.map((e, i) => i === 0 ? { ...e, detail: '999 sent' } : e);
  assert.equal(auditVerify(bad).valid, false);
});
test('export guard rejects secret keys, import guard validates', () => {
  const e = exportGuard({ crmLeads: [{}, {}], apiKey: [{}], invoices: [{}] });
  assert.equal(e.total, 3); assert.deepEqual(e.rejectedKeys, ['apiKey']); assert.equal(e.includesSecrets, false);
  assert.equal(importGuard(e).ok, true);
  assert.equal(importGuard({ format: 'x' }).ok, false);
  assert.equal(importGuard({ format: 'satoro-gojo-export', version: 1, collections: { token: 1 } }).ok, false);
});
test('lead score tiers and opt-out closes contact', () => {
  assert.equal(leadScore({ replied: true, wantsDemo: true, noWebsite: true }).tier, 'hot');
  assert.equal(leadScore({ noWebsite: true }).tier, 'cold');
  assert.equal(leadScore({ optedOut: true, replied: true }).contactAllowed, false);
});
test('deal desk draft halves deposit, sends nothing, no guarantees', () => {
  const d = dealDeskDraft({ business: 'Glow Salon', replied: true, wantsDemo: true, askedPrice: true }, { priceKes: 7500 });
  assert.equal(d.depositKes, 3750); assert.equal(d.sent, false); assert.equal(d.guaranteesResults, false);
  assert.match(d.message, /Satoro from Orvanta/);
});
test('task transitions legal only, external done needs receipt', () => {
  assert.equal(taskTransition({ status: 'queued' }, 'running').ok, true);
  assert.equal(taskTransition({ status: 'done' }, 'running').ok, false);
  assert.equal(taskTransition({ status: 'running', externalAction: true }, 'done').ok, false);
  assert.equal(taskTransition({ status: 'running', externalAction: true, approvalReceipt: true }, 'done').ok, true);
});
test('briefing uses real records, revenue null unless verified', () => {
  const b = briefingReport({ crmLeads: [{ status: 'hot' }], invoices: [{ amount: 7500 }] }, { approvals: [{ id: 'x', status: 'Pending' }], tasks: [{ done: false }] });
  assert.equal(b.revenueVerifiedKes, null); assert.match(b.lines[0], /Hot leads: 1/);
  assert.equal(b.claims.revenueVerified, false);
});
test('summary honest NOT_DONE', () => {
  assert.equal(ownerBatchSummary().status, 'NOT_DONE');
  assert.equal(ownerBatchSummary().externalActionsExecuted, false);
});
