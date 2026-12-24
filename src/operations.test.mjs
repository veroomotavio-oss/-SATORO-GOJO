import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createJob, transitionJob, dueJobs, recoverStaleJobs, nextScheduledRun, evaluateAlerts,
  appendAuditLog, verifyAuditChain, createActionReceipt, requiresApproval,
  createApprovalRequest, decideApprovalRequest, canExecuteWithApproval,
  createHandoff, escalateHandoff, resolveHandoff, recordUsage, summariseUsage,
} from './operations.mjs';

test('job lifecycle with retry backoff and dead-letter', () => {
  let job = createJob({ id: 'j1', type: 'report', runAt: '2026-12-24T00:00:00Z', maxAttempts: 2 });
  assert.equal(dueJobs([job], '2026-12-24T00:01:00Z').length, 1);
  job = transitionJob(job, 'running', { at: '2026-12-24T00:01:00Z' });
  assert.equal(job.attempts, 1);
  job = transitionJob(job, 'failed', { at: '2026-12-24T00:02:00Z', error: 'boom' });
  assert.equal(job.status, 'queued'); // retry scheduled
  assert.ok(Date.parse(job.runAt) > Date.parse('2026-12-24T00:02:00Z'));
  assert.equal(dueJobs([job], '2026-12-24T00:02:30Z').length, 0); // backoff not yet due
  job = transitionJob(job, 'running', { at: job.runAt });
  job = transitionJob(job, 'failed', { at: '2026-12-24T01:00:00Z', error: 'boom again' });
  assert.equal(job.status, 'dead_letter');
  assert.throws(() => transitionJob(job, 'running'), TypeError);
});

test('stale running jobs are recovered, fresh ones untouched', () => {
  let job = createJob({ id: 'j2', type: 'sync', maxAttempts: 3 });
  job = transitionJob(job, 'running', { at: '2026-12-24T00:00:00Z', leaseMinutes: 15 });
  assert.equal(recoverStaleJobs([job], '2026-12-24T00:10:00Z')[0].status, 'running');
  const recovered = recoverStaleJobs([job], '2026-12-24T00:20:00Z')[0];
  assert.equal(recovered.status, 'queued');
  assert.match(recovered.lastError, /lease expired/);
});

test('schedule helper validates interval', () => {
  assert.equal(nextScheduledRun({ intervalMinutes: 60, lastRunAt: '2026-12-24T00:00:00Z' }), '2026-12-24T01:00:00.000Z');
  assert.throws(() => nextScheduledRun({ intervalMinutes: 0 }), TypeError);
});

test('alerts surface dead letters and stale approvals', () => {
  const alerts = evaluateAlerts({
    jobs: [{ id: 'j9', type: 'report', status: 'dead_letter', lastError: 'x' }],
    approvals: [{ id: 'a1', status: 'Pending', createdAt: '2026-12-20T00:00:00Z' }],
    at: '2026-12-24T00:00:00Z',
  });
  assert.deepEqual(alerts.map((a) => a.code).sort(), ['approval_stale', 'job_dead_letter']);
});

test('audit log is append-only and tamper-evident', () => {
  let log = appendAuditLog([], { id: 'e1', actor: 'owner', action: 'approval.decided', at: '2026-12-24T00:00:00Z' });
  log = appendAuditLog(log, { id: 'e2', actor: 'ai', action: 'report.built', detail: { cadence: 'weekly' }, at: '2026-12-24T01:00:00Z' });
  assert.equal(log.length, 2);
  assert.deepEqual(verifyAuditChain(log), { ok: true, entries: 2 });
  const tampered = [{ ...log[0], action: 'approval.forged' }, log[1]];
  assert.equal(verifyAuditChain(tampered).ok, false);
});

test('planned external action is never reported as completed', () => {
  const planned = createActionReceipt({ id: 'r1', action: 'Send WhatsApp message', external: true });
  assert.equal(planned.status, 'planned');
  assert.equal(planned.externalEffectConfirmed, false);
  assert.throws(() => createActionReceipt({ id: 'r2', action: 'Send', external: true, status: 'completed' }), TypeError);
  const done = createActionReceipt({ id: 'r3', action: 'Send', external: true, status: 'completed', evidenceRef: 'msg-123' });
  assert.equal(done.externalEffectConfirmed, true);
});

test('approval centre binds to exact scope and expiry', () => {
  assert.equal(requiresApproval({ category: 'spend' }), true);
  assert.equal(requiresApproval({ publishes: true }), true);
  assert.equal(requiresApproval({ category: 'draft' }), false);
  assert.equal(requiresApproval(null), true); // fail closed
  const action = { title: 'Pay supplier', category: 'spend', amount: 5000, target: 'supplier-x', businessId: 'b1' };
  let req = createApprovalRequest({ id: 'a1', action, at: '2026-12-24T00:00:00Z', expiresAt: '2026-12-25T00:00:00Z' });
  assert.equal(req.executesAction, false);
  assert.equal(canExecuteWithApproval(req, action, '2026-12-24T12:00:00Z').allowed, false); // still pending
  req = decideApprovalRequest(req, { decision: 'Approved', decidedBy: 'owner', at: '2026-12-24T12:00:00Z' });
  assert.equal(canExecuteWithApproval(req, action, '2026-12-24T13:00:00Z').allowed, true);
  assert.equal(canExecuteWithApproval(req, { ...action, amount: 9000 }, '2026-12-24T13:00:00Z').reason, 'scope_changed_since_approval');
  assert.equal(canExecuteWithApproval(req, action, '2026-12-26T00:00:00Z').reason, 'approval_expired');
});

test('human handoff stops AI until resolved', () => {
  let h = createHandoff({ id: 'h1', reason: 'payment_dispute', summary: 'Customer disputes deposit' });
  assert.equal(h.aiMayContinue, false);
  assert.equal(h.escalationLevel, 2);
  h = escalateHandoff(h);
  assert.equal(h.escalationLevel, 3);
  h = resolveHandoff(h, { resolution: 'Owner refunded via M-Pesa, proof saved' });
  assert.equal(h.status, 'resolved');
  assert.equal(h.aiMayContinue, true);
  assert.throws(() => createHandoff({ id: 'h2', reason: 'whatever', summary: 'x' }), TypeError);
});

test('AI usage ledger warns near free-tier limit and gates paid calls', () => {
  let ledger = recordUsage([], { id: 'u1', provider: 'free-provider', units: 850, estimatedCost: 0 });
  let summary = summariseUsage(ledger, { freeTierUnits: 1000 });
  assert.equal(summary.warnings[0].code, 'free_tier_near_limit');
  assert.equal(summary.paidCallNeedsApproval, false);
  ledger = recordUsage(ledger, { id: 'u2', provider: 'free-provider', units: 200, estimatedCost: 1.5 });
  summary = summariseUsage(ledger, { freeTierUnits: 1000, budgetCost: 10 });
  assert.ok(summary.warnings.some((w) => w.code === 'free_tier_exceeded'));
  assert.equal(summary.paidCallNeedsApproval, true);
  assert.equal(summary.totalEstimatedCost, 1.5);
});
