import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorkerJob, gateJobExecution, InMemoryJobStore, runWorkerOnce,
  assertJobStore, WORKER_STORE_INTERFACE, SUPABASE_WORKER_TABLE_SPEC,
} from './worker-runtime.mjs';
import { createApprovalRequest, decideApprovalRequest } from './operations.mjs';

const T0 = '2026-12-24T00:00:00Z';
const approvalAction = { title: 'WhatsApp: send_message', category: 'account', target: '+254700000000', amount: null, businessId: 'b1' };
const approvedReceipt = (action = approvalAction) => decideApprovalRequest(
  createApprovalRequest({ id: 'a1', action, at: T0, expiresAt: '2026-12-25T00:00:00Z' }),
  { decision: 'Approved', decidedBy: 'owner', at: T0 },
);
const connectedWhatsApp = {
  providerId: 'whatsapp', authMethod: 'oauth', status: 'connected',
  accountLabel: 'Orvanta WhatsApp', verifiedAt: T0,
};
const externalJob = (overrides = {}) => createWorkerJob({
  id: 'j-ext', type: 'whatsapp.send', kind: 'external', integrationId: 'whatsapp',
  approvalAction, idempotencyKey: 'whatsapp:send_message:abc12345',
  payload: { to: '+254700000000', body: 'Hello' }, runAt: T0, businessId: 'b1', ...overrides,
});

test('external jobs require known integration, approval scope, idempotency key, no secrets', () => {
  assert.throws(() => externalJob({ integrationId: 'nope' }), TypeError);
  assert.throws(() => externalJob({ approvalAction: null }), TypeError);
  assert.throws(() => externalJob({ idempotencyKey: null }), TypeError);
  assert.throws(() => externalJob({ payload: { accessToken: 'x' } }), /secret-like/);
  assert.throws(() => createWorkerJob({ id: 'x', type: 't', kind: 'sideways' }), TypeError);
  const internal = createWorkerJob({ id: 'j-int', type: 'report.build', runAt: T0 });
  assert.equal(internal.kind, 'internal');
  assert.equal(internal.integrationId, null);
});

test('gate fails closed: not_connected before no_approval, both required', () => {
  const job = externalJob();
  assert.equal(gateJobExecution(job, { at: T0 }).code, 'blocked_not_connected');
  assert.equal(
    gateJobExecution(job, { approvalReceipt: approvedReceipt(), at: T0 }).code,
    'blocked_not_connected',
  );
  // Unverified / mismatched connection records do not count.
  assert.equal(gateJobExecution(job, {
    connectionRecord: { providerId: 'whatsapp', authMethod: 'oauth', status: 'connected' }, at: T0,
  }).code, 'blocked_not_connected');
  assert.equal(gateJobExecution(job, {
    connectionRecord: { ...connectedWhatsApp, providerId: 'email' }, at: T0,
  }).code, 'blocked_not_connected');
  assert.equal(
    gateJobExecution(job, { connectionRecord: connectedWhatsApp, at: T0 }).code,
    'blocked_no_approval',
  );
  // Scope change after approval voids the receipt.
  const wrongScope = approvedReceipt({ ...approvalAction, target: '+254711111111' });
  assert.equal(gateJobExecution(job, {
    connectionRecord: connectedWhatsApp, approvalReceipt: wrongScope, at: T0,
  }).code, 'blocked_no_approval');
  // Expired receipt blocks too.
  assert.equal(gateJobExecution(job, {
    connectionRecord: connectedWhatsApp, approvalReceipt: approvedReceipt(), at: '2026-12-26T00:00:00Z',
  }).code, 'blocked_no_approval');
  assert.equal(gateJobExecution(job, {
    connectionRecord: connectedWhatsApp, approvalReceipt: approvedReceipt(), at: T0,
  }).allowed, true);
  assert.equal(gateJobExecution(createWorkerJob({ id: 'i', type: 't' }), {}).allowed, true);
});

test('store: enqueue dedupes idempotency key, claim/lease/heartbeat ownership', () => {
  const store = new InMemoryJobStore();
  assert.equal(assertJobStore(store), true);
  assert.throws(() => assertJobStore({}), /missing methods/);
  for (const m of WORKER_STORE_INTERFACE) assert.equal(typeof store[m], 'function', m);

  store.enqueue(createWorkerJob({ id: 'j1', type: 'report', runAt: T0 }));
  const dup = store.enqueue(createWorkerJob({
    id: 'j2', type: 'whatsapp.send', kind: 'external', integrationId: 'whatsapp',
    approvalAction, idempotencyKey: 'key-12345678', runAt: T0,
  }));
  assert.equal(dup.duplicate, false);
  const dup2 = store.enqueue(createWorkerJob({
    id: 'j3', type: 'whatsapp.send', kind: 'external', integrationId: 'whatsapp',
    approvalAction, idempotencyKey: 'key-12345678', runAt: T0,
  }));
  assert.equal(dup2.duplicate, true);
  assert.equal(dup2.job.id, 'j2');

  const claimed = store.claimNext({ workerId: 'w1', at: T0, leaseMs: 60_000 });
  assert.equal(claimed.id, 'j1');
  assert.equal(claimed.attempts, 1);
  assert.ok(claimed.claimToken);
  // A second worker cannot claim the leased job or heartbeat/complete it.
  assert.equal(store.claimJob('j1', { workerId: 'w2', at: T0 }), null);
  assert.equal(store.heartbeat('j1', { workerId: 'w2', claimToken: claimed.claimToken, at: T0 }).ok, false);
  assert.equal(store.complete('j1', { workerId: 'w1', claimToken: 'wrong', at: T0 }).ok, false);
  const beat = store.heartbeat('j1', {
    workerId: 'w1', claimToken: claimed.claimToken, at: '2026-12-24T00:00:30Z', leaseMs: 60_000,
  });
  assert.equal(beat.ok, true);
  assert.equal(beat.job.leaseExpiresAt, '2026-12-24T00:01:30.000Z');
  // Heartbeat after lease expiry is refused.
  assert.equal(store.heartbeat('j1', {
    workerId: 'w1', claimToken: claimed.claimToken, at: '2026-12-24T00:02:00Z',
  }).reason, 'lease_expired');
  const done = store.complete('j1', {
    workerId: 'w1', claimToken: claimed.claimToken, at: '2026-12-24T00:01:00Z', result: { ok: true },
  });
  assert.equal(done.job.status, 'succeeded');
  // Returned jobs are copies; mutating one cannot corrupt the store.
  done.job.status = 'queued';
  assert.equal(store.get('j1').status, 'succeeded');
});

test('retry with backoff, then dead-letter; expired lease recovery', () => {
  const store = new InMemoryJobStore();
  store.enqueue(createWorkerJob({ id: 'j1', type: 'flaky', runAt: T0, maxAttempts: 2 }));
  let claimed = store.claimNext({ workerId: 'w1', at: T0 });
  let failed = store.fail('j1', { workerId: 'w1', claimToken: claimed.claimToken, at: T0, error: 'boom' });
  assert.equal(failed.job.status, 'queued');
  assert.equal(failed.deadLettered, false);
  assert.ok(Date.parse(failed.job.runAt) > Date.parse(T0)); // backoff
  assert.equal(store.claimNext({ workerId: 'w1', at: T0 }), null); // not due yet

  claimed = store.claimNext({ workerId: 'w1', at: failed.job.runAt, leaseMs: 1000 });
  assert.equal(claimed.attempts, 2);
  // Worker crashes: lease expires, attempts exhausted -> dead letter.
  const recovered = store.recoverExpired('2026-12-24T01:00:00Z');
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].status, 'dead_letter');
  assert.equal(store.deadLetters().length, 1);

  // With attempts left, an expired lease requeues instead.
  const store2 = new InMemoryJobStore();
  store2.enqueue(createWorkerJob({ id: 'j9', type: 'sync', runAt: T0, maxAttempts: 3 }));
  store2.claimNext({ workerId: 'w1', at: T0, leaseMs: 1000 });
  assert.equal(store2.recoverExpired(T0).length, 0); // lease still valid
  const requeued = store2.recoverExpired('2026-12-24T00:01:00Z');
  assert.equal(requeued[0].status, 'queued');
  assert.equal(requeued[0].workerId, null);
});

test('runWorkerOnce: blocked external job is not claimed and handler never runs', async () => {
  const store = new InMemoryJobStore();
  store.enqueue(externalJob());
  let handlerCalls = 0;
  const handlers = { 'whatsapp.send': async () => { handlerCalls += 1; return { evidenceRef: 'msg-1' }; } };

  let result = await runWorkerOnce({ store, workerId: 'w1', handlers, at: T0 });
  assert.equal(result.status, 'blocked_not_connected');
  assert.equal(result.executed, false);
  assert.equal(handlerCalls, 0);
  assert.equal(store.get('j-ext').status, 'queued');
  assert.equal(store.get('j-ext').attempts, 0); // no attempt burned

  result = await runWorkerOnce({
    store, workerId: 'w1', handlers, at: T0,
    connectionRecordFor: () => connectedWhatsApp,
  });
  assert.equal(result.status, 'blocked_no_approval');
  assert.equal(handlerCalls, 0);
  assert.equal(store.get('j-ext').attempts, 0);

  result = await runWorkerOnce({
    store, workerId: 'w1', handlers, at: T0,
    connectionRecordFor: () => connectedWhatsApp,
    approvalReceiptFor: () => approvedReceipt(),
  });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.executed, true);
  assert.equal(result.job.evidenceRef, 'msg-1');
  assert.equal(handlerCalls, 1);
});

test('runWorkerOnce: external success without evidenceRef is a failure, never faked', async () => {
  const store = new InMemoryJobStore();
  store.enqueue(externalJob({ maxAttempts: 1 }));
  const result = await runWorkerOnce({
    store, workerId: 'w1', at: T0,
    handlers: { 'whatsapp.send': async () => ({ result: 'sent, trust me' }) },
    connectionRecordFor: () => connectedWhatsApp,
    approvalReceiptFor: () => approvedReceipt(),
  });
  assert.equal(result.status, 'dead_letter');
  assert.equal(result.executed, false);
  assert.match(result.job.lastError, /no evidenceRef/);
});

test('runWorkerOnce: internal job, idle, missing handler, handler throw', async () => {
  const store = new InMemoryJobStore();
  assert.equal((await runWorkerOnce({ store, workerId: 'w1', handlers: {}, at: T0 })).status, 'idle');

  store.enqueue(createWorkerJob({ id: 'j1', type: 'report', runAt: T0 }));
  const ok = await runWorkerOnce({
    store, workerId: 'w1', at: T0,
    handlers: { report: async (job, ctx) => { ctx.heartbeat(T0); return { result: { rows: 3 } }; } },
  });
  assert.equal(ok.status, 'succeeded');
  assert.deepEqual(ok.job.result, { rows: 3 });

  store.enqueue(createWorkerJob({ id: 'j2', type: 'unknown.type', runAt: T0, maxAttempts: 1 }));
  const missing = await runWorkerOnce({ store, workerId: 'w1', handlers: {}, at: T0 });
  assert.equal(missing.status, 'dead_letter');
  assert.match(missing.job.lastError, /no handler/);

  store.enqueue(createWorkerJob({ id: 'j3', type: 'boom', runAt: T0, maxAttempts: 2 }));
  const threw = await runWorkerOnce({
    store, workerId: 'w1', at: T0,
    handlers: { boom: async () => { throw new Error('kaput'); } },
  });
  assert.equal(threw.status, 'failed');
  assert.equal(threw.job.status, 'queued'); // retry scheduled
  assert.equal(threw.job.lastError, 'kaput');
});

test('Supabase table spec is owner-scoped, service-role writes, no secrets', () => {
  assert.equal(SUPABASE_WORKER_TABLE_SPEC.table, 'public.gojo_worker_jobs');
  assert.match(SUPABASE_WORKER_TABLE_SPEC.claimStrategy, /SKIP LOCKED/);
  assert.match(SUPABASE_WORKER_TABLE_SPEC.rls, /service_role/);
  assert.equal(SUPABASE_WORKER_TABLE_SPEC.secretsStoredHere, false);
  assert.ok(SUPABASE_WORKER_TABLE_SPEC.uniqueIndexes[0].includes('idempotency_key'));
});
