import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bucketFromWindowPolicy, consumeTokens, peekTokens, validateBucketConfig,
  validateRateLimitStore, createLocalRateLimitStore, createRateLimiter,
} from './rate-limit.mjs';

const bucket = { capacity: 3, refillPerSecond: 1 }; // burst 3, then 1/sec

test('token bucket admits burst, then refills over time', () => {
  let state = null;
  for (let i = 0; i < 3; i += 1) {
    const d = consumeTokens(state, bucket, { now: 0 });
    assert.equal(d.allowed, true);
    state = d.state;
  }
  const denied = consumeTokens(state, bucket, { now: 0 });
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, 'rate_limited');
  assert.equal(denied.retryAfterMs, 1000);
  const afterRefill = consumeTokens(denied.state, bucket, { now: 1000 });
  assert.equal(afterRefill.allowed, true);
  // Refill never exceeds capacity, however long the idle gap.
  assert.equal(peekTokens(afterRefill.state, bucket, { now: 10_000_000 }).tokens, 3);
});

test('cost, clock skew and impossible cost are handled honestly', () => {
  const d = consumeTokens(null, bucket, { cost: 2, now: 5000 });
  assert.equal(d.remaining, 1);
  // Clock moving backwards mints nothing.
  assert.equal(peekTokens(d.state, bucket, { now: 0 }).tokens, 1);
  const impossible = consumeTokens(null, bucket, { cost: 4, now: 0 });
  assert.equal(impossible.allowed, false);
  assert.equal(impossible.reason, 'cost_exceeds_capacity');
  assert.equal(impossible.retryAfterMs, null);
  assert.throws(() => consumeTokens(null, bucket, { cost: 0 }), TypeError);
  assert.equal(validateBucketConfig({ capacity: 0, refillPerSecond: 1 }).ok, false);
  assert.deepEqual(bucketFromWindowPolicy({ maxRequestsPerWindow: 60, windowSeconds: 60 }),
    { capacity: 60, refillPerSecond: 1 });
});

test('local fallback is labelled distributed:false on every decision', async () => {
  const limiter = createRateLimiter({ bucket });
  assert.equal(limiter.distributed, false);
  assert.equal(limiter.storeKind, 'local_memory');
  const first = await limiter.check('acct-1', { now: 0 });
  assert.equal(first.allowed, true);
  assert.equal(first.distributed, false);
  assert.equal('state' in first, false); // bucket state never leaks to callers
  await limiter.check('acct-1', { now: 0 });
  await limiter.check('acct-1', { now: 0 });
  const denied = await limiter.check('acct-1', { now: 0 });
  assert.equal(denied.allowed, false);
  assert.equal(denied.distributed, false);
  // A different key has its own bucket; reset restores the first.
  assert.equal((await limiter.check('acct-2', { now: 0 })).allowed, true);
  await limiter.reset('acct-1');
  assert.equal((await limiter.check('acct-1', { now: 0 })).allowed, true);
  await assert.rejects(() => limiter.check('  '), TypeError);
});

test('local store is memory-bounded and fails closed when full of live buckets', async () => {
  const store = createLocalRateLimitStore({ maxKeys: 2 });
  await store.consume('a', bucket, 1, 0);
  await store.consume('b', bucket, 1, 0);
  const refused = await store.consume('c', bucket, 1, 0);
  assert.equal(refused.allowed, false);
  assert.equal(refused.reason, 'local_store_full');
  // Once buckets refill to full they are prunable, so new keys fit again.
  assert.equal((await store.consume('c', bucket, 1, 60_000)).allowed, true);
});

test('store validation rejects silent or false distributed claims', () => {
  assert.equal(validateRateLimitStore(createLocalRateLimitStore()).ok, true);
  assert.equal(validateRateLimitStore({ kind: 'redis', consume: async () => {} }).ok, false); // no explicit flag
  assert.equal(validateRateLimitStore({ kind: 'local_memory', distributed: true, consume: async () => {} }).ok, false);
  assert.equal(validateRateLimitStore({ distributed: true, consume: async () => {} }).ok, false); // unnamed kind
  assert.throws(() => createRateLimiter({ bucket, store: { distributed: true } }), TypeError);
});

test('a shared store is used as-is and labelled distributed:true', async () => {
  // Stand-in for an atomic Redis/Postgres consume: same pure math, shared Map.
  const shared = new Map();
  const store = {
    kind: 'postgres',
    distributed: true,
    async consume(key, b, cost, now) {
      const decision = consumeTokens(shared.get(key) ?? null, b, { cost, now });
      shared.set(key, decision.state);
      return decision;
    },
  };
  const limiterA = createRateLimiter({ store, bucket, keyPrefix: 'ai' });
  const limiterB = createRateLimiter({ store, bucket, keyPrefix: 'ai' });
  await limiterA.check('acct-1', { now: 0 });
  await limiterB.check('acct-1', { now: 0 });
  await limiterA.check('acct-1', { now: 0 });
  const denied = await limiterB.check('acct-1', { now: 0 }); // shared across "instances"
  assert.equal(denied.allowed, false);
  assert.equal(denied.distributed, true);
  assert.equal(denied.storeKind, 'postgres');
});

test('store failure fails closed by default, fail-open only when explicit', async () => {
  const broken = {
    kind: 'redis', distributed: true,
    async consume() { throw new Error('connection refused'); },
  };
  const closed = await createRateLimiter({ store: broken, bucket }).check('acct-1');
  assert.equal(closed.allowed, false);
  assert.equal(closed.reason, 'store_unavailable');
  assert.equal(closed.distributed, true);
  const open = await createRateLimiter({ store: broken, bucket, onStoreError: 'fail_open' }).check('acct-1');
  assert.equal(open.allowed, true);
  assert.equal(open.reason, 'store_unavailable'); // still labelled, never silent
  assert.equal(open.failMode, 'fail_open');
});
