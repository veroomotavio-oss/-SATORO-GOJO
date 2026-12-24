import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXECUTOR_SPECS, EXECUTOR_PROVIDER_IDS, getExecutorSpec, validateExecutorPayload,
  deriveIdempotencyKey, approvalActionFor, createIntegrationExecutor, createAllExecutors,
} from './integration-executors.mjs';
import { createApprovalRequest, decideApprovalRequest } from './operations.mjs';

const T0 = '2026-12-24T00:00:00Z';
const connected = (providerId) => ({
  providerId, authMethod: 'oauth', status: 'connected',
  accountLabel: `${providerId} account`, verifiedAt: T0,
});
const receiptFor = (providerId, action, payload, businessId = 'b1') => decideApprovalRequest(
  createApprovalRequest({
    id: `a-${providerId}`, action: approvalActionFor(providerId, action, payload, businessId),
    at: T0, expiresAt: '2026-12-25T00:00:00Z',
  }),
  { decision: 'Approved', decidedBy: 'owner', at: T0 },
);

const CASES = [
  ['whatsapp', 'send_message', { to: '+254700000000', body: 'Hello' }],
  ['instagram', 'publish_post', { caption: 'New drop', mediaUrl: 'https://example.com/a.jpg' }],
  ['facebook', 'publish_post', { message: 'Open today' }],
  ['email', 'send_email', { to: 'customer@example.com', subject: 'Your booking', body: 'Confirmed' }],
  ['payments', 'initiate_payment', { amount: 1500, currency: 'KES', payerRef: '+254700000000', description: 'Deposit' }],
  ['payments', 'refund_payment', { paymentRef: 'pay-123', amount: 500, currency: 'KES' }],
  ['shipping', 'create_shipment', { recipientName: 'A Customer', address: 'Nakuru', parcelWeightKg: 1.2 }],
];

test('specs cover the six gated executors, official-only, none pre-connected', () => {
  assert.deepEqual([...EXECUTOR_PROVIDER_IDS].sort(),
    ['email', 'facebook', 'instagram', 'payments', 'shipping', 'whatsapp']);
  assert.ok(EXECUTOR_SPECS.every((s) => s.officialOnly && s.status === 'not_connected'));
  assert.match(getExecutorSpec('payments').officialRoute, /M-Pesa/);
  assert.equal(getExecutorSpec('sms'), null);
  assert.throws(() => createIntegrationExecutor('sms'), TypeError);
});

test('payload validation per provider/action, secrets rejected', () => {
  for (const [providerId, action, payload] of CASES) {
    assert.equal(validateExecutorPayload(providerId, action, payload).ok, true, `${providerId}:${action}`);
  }
  assert.equal(validateExecutorPayload('whatsapp', 'send_message', { to: '0700000000', body: 'x' }).ok, false);
  assert.equal(validateExecutorPayload('whatsapp', 'send_message', { to: '+254700000000' }).ok, false);
  assert.equal(validateExecutorPayload('instagram', 'publish_post', { caption: 'x', mediaUrl: 'http://x/y.jpg' }).ok, false);
  assert.equal(validateExecutorPayload('email', 'send_email', { to: 'nope', subject: 's', body: 'b' }).ok, false);
  assert.equal(validateExecutorPayload('payments', 'initiate_payment',
    { amount: 0, currency: 'kes', payerRef: 'x', description: 'y' }).ok, false);
  assert.equal(validateExecutorPayload('shipping', 'create_shipment',
    { recipientName: 'A', address: 'B', parcelWeightKg: -1 }).ok, false);
  assert.equal(validateExecutorPayload('whatsapp', 'delete_everything', {}).ok, false);
  const secret = validateExecutorPayload('email', 'send_email',
    { to: 'a@b.com', subject: 's', body: 'b', apiKey: 'shh' });
  assert.equal(secret.ok, false);
  assert.ok(secret.errors.some((e) => e.includes('apiKey')));
});

test('idempotency keys are deterministic, payload-bound, explicit keys checked', () => {
  const a = deriveIdempotencyKey('whatsapp', 'send_message', { to: '+254700000000', body: 'Hi' });
  const b = deriveIdempotencyKey('whatsapp', 'send_message', { body: 'Hi', to: '+254700000000' });
  const c = deriveIdempotencyKey('whatsapp', 'send_message', { to: '+254700000000', body: 'Different' });
  assert.equal(a, b); // key order does not matter
  assert.notEqual(a, c);
  assert.equal(deriveIdempotencyKey('email', 'send_email', {}, 'order-42:confirmation'), 'order-42:confirmation');
  assert.throws(() => deriveIdempotencyKey('email', 'send_email', {}, 'short'), TypeError);
});

test('every executor blocks not_connected by default and never calls transport', async () => {
  for (const [providerId, action, payload] of CASES) {
    let transportCalls = 0;
    const executor = createIntegrationExecutor(providerId, {
      transport: async () => { transportCalls += 1; return { evidenceRef: 'x' }; },
    });
    assert.equal(executor.connectionState(), 'not_connected');
    const result = await executor.execute({
      action, payload, businessId: 'b1', at: T0,
      approvalReceipt: receiptFor(providerId, action, payload),
    });
    assert.equal(result.status, 'blocked_not_connected', providerId);
    assert.equal(result.executed, false);
    assert.equal(result.externalEffectConfirmed, false);
    assert.equal(transportCalls, 0, providerId);
  }
});

test('connected but unapproved / wrong-scope / no transport all block, nothing sent', async () => {
  const [providerId, action, payload] = CASES[0];
  let transportCalls = 0;
  const transport = async () => { transportCalls += 1; return { evidenceRef: 'msg-1' }; };

  const noApproval = createIntegrationExecutor(providerId, { connectionRecord: connected(providerId), transport });
  assert.equal((await noApproval.execute({ action, payload, businessId: 'b1', at: T0 })).status, 'blocked_no_approval');

  const wrongScope = receiptFor(providerId, action, { ...payload, to: '+254711111111' });
  assert.equal((await noApproval.execute({
    action, payload, businessId: 'b1', at: T0, approvalReceipt: wrongScope,
  })).status, 'blocked_no_approval');

  // Approval for a different amount cannot be reused for payments.
  const payPayload = { amount: 1500, currency: 'KES', payerRef: '+254700000000', description: 'Deposit' };
  const payments = createIntegrationExecutor('payments', { connectionRecord: connected('payments'), transport });
  const cheapReceipt = receiptFor('payments', 'initiate_payment', { ...payPayload, amount: 100 });
  assert.equal((await payments.execute({
    action: 'initiate_payment', payload: payPayload, businessId: 'b1', at: T0, approvalReceipt: cheapReceipt,
  })).status, 'blocked_no_approval');

  // Connected + approved but no official transport injected: still blocked.
  const noTransport = createIntegrationExecutor(providerId, { connectionRecord: connected(providerId) });
  const result = await noTransport.execute({
    action, payload, businessId: 'b1', at: T0, approvalReceipt: receiptFor(providerId, action, payload),
  });
  assert.equal(result.status, 'blocked_not_connected');
  assert.equal(result.reason, 'official_transport_not_configured');
  assert.equal(transportCalls, 0);
});

test('invalid payload blocks before any gate or transport call', async () => {
  let transportCalls = 0;
  const executor = createIntegrationExecutor('email', {
    connectionRecord: connected('email'),
    transport: async () => { transportCalls += 1; return { evidenceRef: 'x' }; },
  });
  const result = await executor.execute({
    action: 'send_email', payload: { to: 'not-an-email', subject: '', body: '' }, at: T0,
  });
  assert.equal(result.status, 'invalid_payload');
  assert.equal(result.executed, false);
  assert.ok(result.errors.length >= 2);
  assert.equal(transportCalls, 0);
});

test('connected + approved + transport executes once; duplicate key does not re-send', async () => {
  const [providerId, action, payload] = CASES[4]; // payments initiate
  const seen = [];
  const executor = createIntegrationExecutor(providerId, {
    connectionRecord: connected(providerId),
    transport: async (call) => { seen.push(call); return { evidenceRef: 'mpesa-checkout-123' }; },
  });
  const args = {
    action, payload, businessId: 'b1', at: T0,
    approvalReceipt: receiptFor(providerId, action, payload),
  };
  const first = await executor.execute(args);
  assert.equal(first.status, 'executed');
  assert.equal(first.executed, true);
  assert.equal(first.externalEffectConfirmed, true);
  assert.equal(first.evidenceRef, 'mpesa-checkout-123');
  assert.equal(seen[0].idempotencyKey, first.idempotencyKey);

  const second = await executor.execute(args);
  assert.equal(second.status, 'duplicate');
  assert.equal(second.executed, false);
  assert.equal(second.evidenceRef, 'mpesa-checkout-123');
  assert.equal(seen.length, 1); // transport not called again
});

test('transport failure / missing evidence is never reported as executed, retry allowed', async () => {
  const [providerId, action, payload] = CASES[3]; // email
  let attempts = 0;
  const executor = createIntegrationExecutor(providerId, {
    connectionRecord: connected(providerId),
    transport: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('provider timeout');
      if (attempts === 2) return {}; // no evidence
      return { evidenceRef: 'email-789' };
    },
  });
  const args = {
    action, payload, businessId: 'b1', at: T0,
    approvalReceipt: receiptFor(providerId, action, payload),
  };
  const failed = await executor.execute(args);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.executed, false);
  assert.equal(failed.retryable, true);
  const noEvidence = await executor.execute(args);
  assert.equal(noEvidence.status, 'failed_no_evidence');
  assert.equal(noEvidence.externalEffectConfirmed, false);
  const retried = await executor.execute(args); // same idempotency key throughout
  assert.equal(retried.status, 'executed');
  assert.equal(retried.idempotencyKey, failed.idempotencyKey);
});

test('createAllExecutors returns all six, each gated by default', async () => {
  const executors = createAllExecutors();
  assert.deepEqual(Object.keys(executors).sort(), [...EXECUTOR_PROVIDER_IDS].sort());
  const result = await executors.shipping.execute({
    action: 'create_shipment',
    payload: { recipientName: 'A', address: 'Nakuru', parcelWeightKg: 1 },
    at: T0,
  });
  assert.equal(result.status, 'blocked_not_connected');
  assert.equal(result.executed, false);
});
