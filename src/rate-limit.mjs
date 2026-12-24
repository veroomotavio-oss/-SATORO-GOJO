// Distributed rate limiting — design + code (free / code-only slice).
//
// What this is: a token-bucket limiter behind a store interface, so the
// backend can swap the local in-memory store for a shared (distributed)
// store — Redis, Postgres, Upstash, etc. — without changing call sites.
// What this is NOT: a distributed limiter by itself. With no shared store
// supplied, createRateLimiter() falls back to a per-process memory store
// and every decision is labelled `distributed: false`. That fallback
// resets on restart and does not coordinate across instances; it must
// never be reported as distributed protection (see
// docs/SECURITY_RESEARCH_GAPS.md for the owner decision + rollout steps).
//
// Store contract (the atomicity requirement is the whole point):
//   store = {
//     kind: string,            // e.g. 'redis' | 'postgres' | 'local_memory'
//     distributed: boolean,    // true ONLY if all instances share the state
//     async consume(key, bucket, cost, nowMs) -> decision,
//     async peek(key, bucket, nowMs) -> decision-like state (optional),
//     async reset(key) -> void (optional),
//   }
// `consume` MUST refill + check + deduct as ONE atomic step in the shared
// store (a Redis Lua script, a Postgres transaction / advisory lock, or
// equivalent). A get-then-set from two instances races and over-admits;
// validateRateLimitStore() cannot detect that race, so a store may only
// claim `distributed: true` when its consume is atomic — that claim is
// reviewed, not assumed. Keys should be opaque/hashed by the caller when
// they derive from IPs or account ids; this module never logs keys.

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export const RATE_LIMIT_STORE_INTERFACE = Object.freeze({
  requiredMethods: Object.freeze(['consume']),
  optionalMethods: Object.freeze(['peek', 'reset']),
  atomicConsumeRequired: true,
  distributedClaim:
    'distributed:true only when every backend instance shares one store AND consume refills/checks/deducts atomically (Lua script, SQL transaction, or equivalent).',
  localFallback: 'No store supplied => per-process memory store, distributed:false on every decision.',
});

export function validateBucketConfig(bucket) {
  const errors = [];
  if (!isRecord(bucket)) return { ok: false, errors: ['bucket must be an object'] };
  if (!Number.isFinite(bucket.capacity) || bucket.capacity < 1) {
    errors.push('capacity must be a number >= 1 (burst size)');
  }
  if (!Number.isFinite(bucket.refillPerSecond) || bucket.refillPerSecond <= 0) {
    errors.push('refillPerSecond must be a number > 0 (sustained rate)');
  }
  return { ok: errors.length === 0, errors };
}

/** Bucket from the existing window policy shape (security-backup.mjs). */
export function bucketFromWindowPolicy({ maxRequestsPerWindow, windowSeconds } = {}) {
  if (!Number.isInteger(maxRequestsPerWindow) || maxRequestsPerWindow < 1) {
    throw new TypeError('maxRequestsPerWindow must be a positive integer');
  }
  if (!Number.isFinite(windowSeconds) || windowSeconds <= 0) {
    throw new TypeError('windowSeconds must be > 0');
  }
  return Object.freeze({
    capacity: maxRequestsPerWindow,
    refillPerSecond: maxRequestsPerWindow / windowSeconds,
  });
}

/**
 * Pure token-bucket step. State is { tokens, updatedAtMs } (null = full).
 * Returns the decision plus the next state to persist. A distributed
 * store runs exactly this math inside its atomic step; keeping it pure
 * lets tests prove the arithmetic the Lua/SQL version must reproduce.
 * Clock skew (now before updatedAtMs) never mints or burns tokens.
 */
export function consumeTokens(state, bucket, { cost = 1, now = Date.now() } = {}) {
  const check = validateBucketConfig(bucket);
  if (!check.ok) throw new TypeError(check.errors.join('; '));
  if (!Number.isFinite(cost) || cost <= 0) throw new TypeError('cost must be a number > 0');
  if (!Number.isFinite(now)) throw new TypeError('now must be a finite timestamp (ms)');

  const priorTokens = isRecord(state) && Number.isFinite(state.tokens) ? state.tokens : bucket.capacity;
  const priorAt = isRecord(state) && Number.isFinite(state.updatedAtMs) ? state.updatedAtMs : now;
  const elapsedSeconds = Math.max(0, (now - priorAt) / 1000);
  const tokens = Math.min(bucket.capacity, Math.max(0, priorTokens + elapsedSeconds * bucket.refillPerSecond));

  if (cost > bucket.capacity) {
    // Can never be satisfied, however long the caller waits.
    return {
      allowed: false, reason: 'cost_exceeds_capacity', cost,
      remaining: Math.floor(tokens), retryAfterMs: null,
      state: { tokens, updatedAtMs: Math.max(now, priorAt) },
    };
  }
  if (tokens >= cost) {
    const left = tokens - cost;
    return {
      allowed: true, reason: 'allowed', cost,
      remaining: Math.floor(left), retryAfterMs: null,
      state: { tokens: left, updatedAtMs: Math.max(now, priorAt) },
    };
  }
  const deficit = cost - tokens;
  return {
    allowed: false, reason: 'rate_limited', cost,
    remaining: Math.floor(tokens),
    retryAfterMs: Math.ceil((deficit / bucket.refillPerSecond) * 1000),
    state: { tokens, updatedAtMs: Math.max(now, priorAt) },
  };
}

/** Read-only view: refilled token count without deducting. */
export function peekTokens(state, bucket, { now = Date.now() } = {}) {
  const check = validateBucketConfig(bucket);
  if (!check.ok) throw new TypeError(check.errors.join('; '));
  const priorTokens = isRecord(state) && Number.isFinite(state.tokens) ? state.tokens : bucket.capacity;
  const priorAt = isRecord(state) && Number.isFinite(state.updatedAtMs) ? state.updatedAtMs : now;
  const tokens = Math.min(
    bucket.capacity,
    Math.max(0, priorTokens + Math.max(0, (now - priorAt) / 1000) * bucket.refillPerSecond),
  );
  return { tokens, remaining: Math.floor(tokens), capacity: bucket.capacity };
}

export function validateRateLimitStore(store) {
  const errors = [];
  if (!isRecord(store)) return { ok: false, errors: ['store must be an object'] };
  if (typeof store.consume !== 'function') errors.push('store.consume(key, bucket, cost, nowMs) is required');
  for (const method of RATE_LIMIT_STORE_INTERFACE.optionalMethods) {
    if (store[method] !== undefined && typeof store[method] !== 'function') {
      errors.push(`store.${method}, when present, must be a function`);
    }
  }
  if (typeof store.distributed !== 'boolean') {
    errors.push('store.distributed must be an explicit boolean — no silent claim either way');
  }
  if (store.distributed === true && (typeof store.kind !== 'string' || !store.kind || store.kind === 'local_memory')) {
    errors.push('a distributed store must name its kind (e.g. redis, postgres); local_memory is never distributed');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Local fallback store. Honest limits: one process, resets on restart,
 * no cross-instance coordination. Bounded memory: full/idle buckets are
 * pruned, and a brand-new key at capacity is refused (fail closed)
 * rather than evicting a live bucket or growing without bound.
 */
export function createLocalRateLimitStore({ maxKeys = 5_000 } = {}) {
  if (!Number.isInteger(maxKeys) || maxKeys < 1) throw new TypeError('maxKeys must be a positive integer');
  const buckets = new Map();
  const prune = (now) => {
    for (const [key, entry] of buckets) {
      // A bucket that has refilled to full is indistinguishable from absent.
      if (peekTokens(entry.state, entry.bucket, { now }).tokens >= entry.bucket.capacity) {
        buckets.delete(key);
      }
    }
  };
  return {
    kind: 'local_memory',
    distributed: false,
    async consume(key, bucket, cost = 1, now = Date.now()) {
      const existing = buckets.get(key);
      if (!existing && buckets.size >= maxKeys) {
        prune(now);
        if (buckets.size >= maxKeys) {
          return {
            allowed: false, reason: 'local_store_full', cost,
            remaining: 0, retryAfterMs: null, state: null,
          };
        }
      }
      const decision = consumeTokens(existing?.state ?? null, bucket, { cost, now });
      buckets.set(key, { state: decision.state, bucket });
      return decision;
    },
    async peek(key, bucket, now = Date.now()) {
      const existing = buckets.get(key);
      return peekTokens(existing?.state ?? null, bucket, { now });
    },
    async reset(key) { buckets.delete(key); },
    size: () => buckets.size,
  };
}

function normaliseKey(key, keyPrefix) {
  if (typeof key !== 'string' || key.trim().length === 0) {
    throw new TypeError('rate-limit key is required (opaque account/IP-derived id)');
  }
  const trimmed = key.trim();
  if (trimmed.length > 256) throw new TypeError('rate-limit key exceeds 256 characters');
  return keyPrefix ? `${keyPrefix}:${trimmed}` : trimmed;
}

/**
 * Limiter facade. Without a store it uses the local fallback and says so
 * on every decision. `onStoreError` defaults to fail-closed: if a shared
 * store is unreachable, requests are refused with reason
 * 'store_unavailable' instead of silently unlimited. 'fail_open' exists
 * for low-risk read paths only and is still labelled in the decision.
 */
export function createRateLimiter({
  store = null, bucket, keyPrefix = '', onStoreError = 'fail_closed',
} = {}) {
  const bucketCheck = validateBucketConfig(bucket);
  if (!bucketCheck.ok) throw new TypeError(bucketCheck.errors.join('; '));
  if (!['fail_closed', 'fail_open'].includes(onStoreError)) {
    throw new TypeError("onStoreError must be 'fail_closed' or 'fail_open'");
  }
  const effectiveStore = store ?? createLocalRateLimitStore();
  const storeCheck = validateRateLimitStore(effectiveStore);
  if (!storeCheck.ok) throw new TypeError(`Invalid rate-limit store: ${storeCheck.errors.join('; ')}`);

  const label = {
    distributed: effectiveStore.distributed === true,
    storeKind: effectiveStore.kind ?? 'unknown',
  };
  return {
    ...label,
    bucket: Object.freeze({ ...bucket }),
    async check(key, { cost = 1, now = Date.now() } = {}) {
      const fullKey = normaliseKey(key, keyPrefix);
      try {
        const decision = await effectiveStore.consume(fullKey, bucket, cost, now);
        const { state, ...publicDecision } = decision ?? {};
        void state; // bucket state stays in the store, never in responses
        return { ...publicDecision, ...label };
      } catch {
        return {
          allowed: onStoreError === 'fail_open',
          reason: 'store_unavailable', cost,
          remaining: 0, retryAfterMs: null, failMode: onStoreError, ...label,
        };
      }
    },
    async peek(key, { now = Date.now() } = {}) {
      const fullKey = normaliseKey(key, keyPrefix);
      if (typeof effectiveStore.peek !== 'function') {
        return { supported: false, ...label };
      }
      try {
        return { supported: true, ...(await effectiveStore.peek(fullKey, bucket, now)), ...label };
      } catch {
        return { supported: true, reason: 'store_unavailable', ...label };
      }
    },
    async reset(key) {
      const fullKey = normaliseKey(key, keyPrefix);
      if (typeof effectiveStore.reset !== 'function') return { supported: false, ...label };
      await effectiveStore.reset(fullKey);
      return { supported: true, ...label };
    },
  };
}
