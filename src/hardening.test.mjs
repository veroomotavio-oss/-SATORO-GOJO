import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalJson, fullPayloadHash, createBoundApproval, decideBoundApproval,
  consumeBoundApproval, accountScopedKey, assertWorkspaceAccount,
  scopeWorkspaceToAccount, selectNextRunnableJob, leaseState, wrapAsyncJobStore,
  sanitizeExecutorPayload, idempotencyFingerprint, assertConnectionBinding,
  createTombstone, applyTombstones, mergeTombstones, createSerialQueue,
  validateWorkspacePayload, minimalHealth, proxyAwareClientKey, HARDENING_STATUS,
} from './hardening.mjs';

const AT = '2026-12-24T09:00:00.000Z';
const action = { title: 'WhatsApp: send_message', category: 'publish', target: '+254700000000', businessId: 'b1' };
const payload = { to: '+254700000000', body: 'Hello' };

test('canonical hash binds every payload field, key order irrelevant', () => {
  assert.equal(canonicalJson({ b: 1, a: 2 }), canonicalJson({ a: 2, b: 1 }));
  assert.notEqual(fullPayloadHash(payload), fullPayloadHash({ ...payload, body: 'Changed' }));
});

test('approval: owner != requester, full payload, single-use', () => {
  assert.throws(() => createBoundApproval({ id: 'a1', action, payload, requestedBy: 'owner', ownerId: 'owner', at: AT }), /cannot be/);
  const req = createBoundApproval({ id: 'a1', action, payload, requestedBy: 'ai', ownerId: 'owner', at: AT });
  assert.throws(() => decideBoundApproval(req, { decision: 'Approved', decidedBy: 'ai', at: AT }), /own request/);
  assert.throws(() => decideBoundApproval(req, { decision: 'Approved', decidedBy: 'stranger', at: AT }), /only the owner/);
  const approved = decideBoundApproval(req, { decision: 'Approved', decidedBy: 'owner', at: AT });
  assert.equal(consumeBoundApproval(approved, { action, payload: { ...payload, body: 'x' }, at: AT }).allowed, false);
  const first = consumeBoundApproval(approved, { action, payload, at: AT });
  assert.equal(first.allowed, true);
  assert.equal(consumeBoundApproval(first.receipt, { action, payload, at: AT }).reason, 'approval_already_consumed');
});

test('account-scoped store refuses cross-account workspace', () => {
  assert.equal(accountScopedKey('u1', 'workspace'), 'gojo:u1:workspace');
  assert.equal(assertWorkspaceAccount({ accountId: 'u2' }, 'u1').ok, false);
  assert.equal(assertWorkspaceAccount({}, 'u1').reason, 'workspace_not_account_scoped');
  assert.equal(scopeWorkspaceToAccount({ tasks: [] }, 'u1').accountId, 'u1');
  assert.throws(() => scopeWorkspaceToAccount({ accountId: 'u2' }, 'u1'), /another account/);
});

test('worker selection skips blocked head-of-line and ages old jobs first', () => {
  const jobs = [
    { id: 'blocked', status: 'queued', runAt: AT, createdAt: AT, kind: 'external' },
    { id: 'newer', status: 'queued', runAt: AT, createdAt: '2026-12-24T08:59:00.000Z', kind: 'internal' },
    { id: 'older', status: 'queued', runAt: AT, createdAt: '2026-12-24T08:00:00.000Z', kind: 'internal' },
  ];
  const picked = selectNextRunnableJob(jobs, { at: AT, isBlocked: (j) => j.id === 'blocked' });
  assert.equal(picked.id, 'older');
});

test('lease clock guard tolerates skew, fails closed beyond', () => {
  const job = { status: 'running', leaseExpiresAt: AT };
  assert.equal(leaseState(job, { at: '2026-12-24T09:00:10.000Z' }).state, 'active_within_skew');
  assert.equal(leaseState(job, { at: '2026-12-24T09:05:00.000Z' }).state, 'expired');
});

test('async store adapter promisifies every method', async () => {
  const sync = Object.fromEntries(['enqueue', 'get', 'list', 'claimJob', 'claimNext', 'heartbeat',
    'complete', 'fail', 'cancel', 'recoverExpired', 'deadLetters'].map((m) => [m, () => m]));
  const wrapped = wrapAsyncJobStore(sync);
  assert.equal(await wrapped.claimNext(), 'claimNext');
  assert.throws(() => wrapAsyncJobStore({}), /missing method/);
});

test('executor allowlist rejects unknown fields, fingerprint binds account', () => {
  assert.equal(sanitizeExecutorPayload('whatsapp', 'send_message', payload).ok, true);
  const bad = sanitizeExecutorPayload('whatsapp', 'send_message', { ...payload, apiKey: 'x' });
  assert.equal(bad.ok, false);
  const a = idempotencyFingerprint({ accountId: 'u1', businessId: 'b1', providerId: 'whatsapp', action: 'send_message', payload });
  const b = idempotencyFingerprint({ accountId: 'u2', businessId: 'b1', providerId: 'whatsapp', action: 'send_message', payload });
  assert.notEqual(a, b);
});

test('connection binding requires matching account/business', () => {
  assert.equal(assertConnectionBinding({}, { accountId: 'u1' }).ok, false);
  assert.equal(assertConnectionBinding({ accountId: 'u2' }, { accountId: 'u1' }).reason, 'connection_other_account');
  assert.equal(assertConnectionBinding({ accountId: 'u1', businessId: 'b2' }, { accountId: 'u1', businessId: 'b1' }).ok, false);
  assert.equal(assertConnectionBinding({ accountId: 'u1', businessId: 'b1' }, { accountId: 'u1', businessId: 'b1' }).ok, true);
});

test('tombstones remove records everywhere and merge newest', () => {
  const t1 = createTombstone({ collection: 'tasks', id: 't1', at: AT });
  const out = applyTombstones({ tasks: [{ id: 't1' }, { id: 't2' }], notes: [{ id: 't1' }] }, [t1]);
  assert.deepEqual(out.tasks.map((r) => r.id), ['t2']);
  assert.equal(out.notes.length, 1);
  assert.equal(mergeTombstones([t1], [t1]).length, 1);
});

test('serial queue runs in order, never concurrently', async () => {
  const q = createSerialQueue();
  const order = [];
  await Promise.all([1, 2, 3].map((n) => q.enqueue(async () => {
    await new Promise((r) => setTimeout(r, 5));
    order.push(n);
  })));
  assert.deepEqual(order, [1, 2, 3]);
});

test('workspace schema validation rejects unknown/mistyped fields', () => {
  assert.equal(validateWorkspacePayload({ tasks: [{ id: '1' }], moduleRecords: { orders: [] } }).ok, true);
  assert.equal(validateWorkspacePayload({ tasks: 'nope' }).ok, false);
  assert.equal(validateWorkspacePayload({ evil: [] }).ok, false);
  assert.equal(validateWorkspacePayload({ moduleRecords: { orders: [42] } }).ok, false);
});

test('minimal health discloses no config; proxy key needs trusted peer', () => {
  assert.deepEqual(Object.keys(minimalHealth()).sort(), ['ok', 'service']);
  const headers = { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' };
  assert.equal(proxyAwareClientKey({ remoteAddress: '9.9.9.9', headers }), '9.9.9.9');
  assert.equal(proxyAwareClientKey({ remoteAddress: '10.0.0.1', headers, trustedProxies: ['10.0.0.1'] }), '1.2.3.4');
});

test('status stays NOT DONE with exact blockers', () => {
  assert.equal(HARDENING_STATUS.status, 'NOT DONE');
  assert.ok(HARDENING_STATUS.stillBlocked.length >= 4);
});
