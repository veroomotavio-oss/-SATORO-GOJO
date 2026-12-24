import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENTS, createQueue, createJob, enqueueJob, claimNextJob, completeJob,
  failJob, blockJob, unblockJob, cancelJob, scheduleJob, recoverStaleJobs,
  queueStats, listRuns, backoffMs,
} from './workforce.mjs';

const NOW = '2026-12-24T09:00:00.000Z';
const job = (id, extra = {}) => createJob({
  id, agentId: 'research', title: `Job ${id}`,
  deliverable: { kind: 'report', title: `Report ${id}` }, ...extra,
}, { now: NOW });

test('roster has the six checklist agents with external actions named', () => {
  assert.deepEqual(AGENTS.map((a) => a.id), ['ceo', 'research', 'website', 'marketing', 'sales', 'finance']);
  assert.ok(AGENTS.find((a) => a.id === 'marketing').externalActions.includes('post_content'));
  assert.throws(() => createJob({ agentId: 'intern', title: 'x', deliverable: { title: 'y' } }), /Unknown agent/);
});

test('assignment carries owner, deadline, priority and deliverable spec', () => {
  const j = job('j1', { priority: 'High', deadline: '2026-12-25T09:00:00.000Z', projectId: 'p1' });
  assert.equal(j.owner, 'research');
  assert.equal(j.status, 'Queued');
  assert.equal(j.requiresApproval, false);
  const scheduled = job('j2', { scheduledFor: '2026-12-26T09:00:00.000Z' });
  assert.equal(scheduled.status, 'Scheduled');
});

test('claim order: priority, then deadline; future jobs are not due', () => {
  let queue = createQueue();
  queue = enqueueJob(queue, job('low', { priority: 'Low' }));
  queue = enqueueJob(queue, job('high-late', { priority: 'High', deadline: '2026-12-28T09:00:00.000Z' }));
  queue = enqueueJob(queue, job('high-early', { priority: 'High', deadline: '2026-12-25T09:00:00.000Z' }));
  queue = enqueueJob(queue, job('future', { priority: 'High', scheduledFor: '2026-12-30T09:00:00.000Z' }));
  const first = claimNextJob(queue, { now: NOW, workerId: 'phone' });
  assert.equal(first.job.id, 'high-early');
  assert.equal(first.job.status, 'Running');
  assert.equal(first.job.attempts, 1);
  const second = claimNextJob(first.queue, { now: NOW });
  assert.equal(second.job.id, 'high-late');
  // Original queue untouched (pure functions).
  assert.equal(queue.jobs.find((j) => j.id === 'high-early').status, 'Queued');
});

test('complete records a deliverable with no external effect by default', () => {
  let queue = enqueueJob(createQueue(), job('j1'));
  ({ queue } = claimNextJob(queue, { now: NOW }));
  const done = completeJob(queue, 'j1', { deliverable: { body: 'findings...' } }, { now: NOW });
  assert.equal(done.deliverable.status, 'recorded');
  assert.equal(done.deliverable.externalEffect, 'none');
  assert.equal(done.queue.jobs[0].status, 'Completed');
  assert.ok(listRuns(done.queue, 'j1').some((r) => r.outcome === 'succeeded'));
  assert.throws(() => completeJob(done.queue, 'j1', { deliverable: {} }), /only a Running job/);
});

test('external actions cannot complete without a matching approval receipt', () => {
  let queue = enqueueJob(createQueue(), job('post', {
    agentId: 'marketing', externalAction: 'post_content',
  }));
  assert.equal(queue.jobs[0].requiresApproval, true);
  ({ queue } = claimNextJob(queue, { now: NOW }));
  assert.throws(() => completeJob(queue, 'post', { deliverable: { body: 'caption' } }), /approval receipt/);
  assert.throws(() => completeJob(queue, 'post', {
    deliverable: {}, approvalReceipt: { approvalId: 'a1', action: 'send_campaign', status: 'Approved' },
  }), /not this job/);
  assert.throws(() => completeJob(queue, 'post', {
    deliverable: {}, approvalReceipt: { approvalId: 'a1', action: 'post_content', status: 'Pending' },
  }), /not Approved/);
  const done = completeJob(queue, 'post', {
    deliverable: { body: 'caption + asset ref' },
    approvalReceipt: { approvalId: 'a1', action: 'post_content', status: 'Approved', decidedAt: NOW },
  }, { now: NOW });
  assert.equal(done.deliverable.externalEffect, 'approved:post_content');
  assert.equal(done.deliverable.approvalReceipt.approvalId, 'a1');
});

test('failure retries with backoff, then fails permanently with history', () => {
  assert.equal(backoffMs(1, 60000), 60000);
  assert.equal(backoffMs(2, 60000), 120000);
  assert.equal(backoffMs(99, 60000, 3600000), 3600000);
  let queue = enqueueJob(createQueue(), job('flaky', { maxRetries: 1 }));
  ({ queue } = claimNextJob(queue, { now: NOW }));
  queue = failJob(queue, 'flaky', { error: 'network down' }, { now: NOW });
  assert.equal(queue.jobs[0].status, 'RetryScheduled');
  assert.equal(queue.jobs[0].scheduledFor, '2026-12-24T09:01:00.000Z');
  // Not claimable before the retry time.
  assert.equal(claimNextJob(queue, { now: NOW }).job, null);
  ({ queue } = claimNextJob(queue, { now: '2026-12-24T09:02:00.000Z' }));
  queue = failJob(queue, 'flaky', { error: 'still down' }, { now: '2026-12-24T09:02:00.000Z' });
  assert.equal(queue.jobs[0].status, 'Failed');
  assert.equal(queue.jobs[0].lastError, 'still down');
  const outcomes = listRuns(queue, 'flaky').map((r) => r.outcome);
  assert.deepEqual(outcomes, ['claimed', 'retry_scheduled', 'claimed', 'failed']);
});

test('non-retryable failure and block/unblock/cancel/schedule', () => {
  let queue = enqueueJob(createQueue(), job('j1'));
  ({ queue } = claimNextJob(queue, { now: NOW }));
  queue = failJob(queue, 'j1', { error: 'bad input', retryable: false }, { now: NOW });
  assert.equal(queue.jobs[0].status, 'Failed');

  queue = enqueueJob(createQueue(), job('j2'));
  queue = blockJob(queue, 'j2', 'Waiting for owner price', { now: NOW });
  assert.equal(claimNextJob(queue, { now: NOW }).job, null);
  queue = unblockJob(queue, 'j2', { now: NOW });
  queue = scheduleJob(queue, 'j2', '2026-12-27T09:00:00.000Z', { now: NOW });
  assert.equal(queue.jobs[0].status, 'Scheduled');
  queue = cancelJob(queue, 'j2', { now: NOW, reason: 'Owner cancelled' });
  assert.equal(queue.jobs[0].status, 'Cancelled');
});

test('stale Running jobs are recovered after lease expiry only', () => {
  let queue = enqueueJob(createQueue(), job('j1'));
  ({ queue } = claimNextJob(queue, { now: NOW, workerId: 'phone' }));
  const early = recoverStaleJobs(queue, { now: '2026-12-24T09:05:00.000Z', leaseMs: 15 * 60 * 1000 });
  assert.deepEqual(early.recovered, []);
  const late = recoverStaleJobs(queue, { now: '2026-12-24T09:20:00.000Z', leaseMs: 15 * 60 * 1000 });
  assert.deepEqual(late.recovered, ['j1']);
  assert.equal(late.queue.jobs[0].status, 'Queued');
  assert.ok(listRuns(late.queue, 'j1').some((r) => r.outcome === 'recovered'));
});

test('queue stats summarise status, agents, due and overdue', () => {
  let queue = createQueue();
  queue = enqueueJob(queue, job('a', { deadline: '2026-12-23T09:00:00.000Z' }));
  queue = enqueueJob(queue, job('b', { agentId: 'sales' }));
  const claimed = claimNextJob(queue, { now: NOW });
  queue = claimed.queue;
  queue = completeJob(queue, claimed.job.id, { deliverable: { body: 'x' } }, { now: NOW }).queue;
  const stats = queueStats(queue, { now: NOW });
  assert.equal(stats.total, 2);
  assert.equal(stats.byStatus.Completed, 1);
  assert.equal(stats.deliverables, 1);
  assert.equal(stats.runs.succeeded, 1);
});
