export interface TokenBucket {
  capacity: number;
  refillPerSecond: number;
}

export interface BucketState {
  tokens: number;
  updatedAtMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  reason: 'allowed' | 'rate_limited' | 'cost_exceeds_capacity' | 'local_store_full' | 'store_unavailable';
  cost: number;
  remaining: number;
  retryAfterMs: number | null;
  distributed: boolean;
  storeKind: string;
  failMode?: 'fail_closed' | 'fail_open';
}

export interface RateLimitStore {
  kind: string;
  /** True only for a shared store whose consume is atomic across instances. */
  distributed: boolean;
  consume(
    key: string,
    bucket: TokenBucket,
    cost: number,
    nowMs: number,
  ): Promise<Omit<RateLimitDecision, 'distributed' | 'storeKind'> & { state: BucketState | null }>;
  peek?(key: string, bucket: TokenBucket, nowMs: number): Promise<{ tokens: number; remaining: number; capacity: number }>;
  reset?(key: string): Promise<void>;
}

export declare const RATE_LIMIT_STORE_INTERFACE: Readonly<{
  requiredMethods: readonly string[];
  optionalMethods: readonly string[];
  atomicConsumeRequired: boolean;
  distributedClaim: string;
  localFallback: string;
}>;

export declare function validateBucketConfig(bucket: unknown): { ok: boolean; errors: string[] };
export declare function bucketFromWindowPolicy(input: {
  maxRequestsPerWindow: number;
  windowSeconds: number;
}): Readonly<TokenBucket>;
export declare function consumeTokens(
  state: BucketState | null,
  bucket: TokenBucket,
  options?: { cost?: number; now?: number },
): Omit<RateLimitDecision, 'distributed' | 'storeKind'> & { state: BucketState };
export declare function peekTokens(
  state: BucketState | null,
  bucket: TokenBucket,
  options?: { now?: number },
): { tokens: number; remaining: number; capacity: number };
export declare function validateRateLimitStore(store: unknown): { ok: boolean; errors: string[] };
export declare function createLocalRateLimitStore(options?: { maxKeys?: number }): RateLimitStore & {
  distributed: false;
  size: () => number;
};
export declare function createRateLimiter(options: {
  store?: RateLimitStore | null;
  bucket: TokenBucket;
  keyPrefix?: string;
  onStoreError?: 'fail_closed' | 'fail_open';
}): {
  distributed: boolean;
  storeKind: string;
  bucket: Readonly<TokenBucket>;
  check(key: string, options?: { cost?: number; now?: number }): Promise<RateLimitDecision>;
  peek(key: string, options?: { now?: number }): Promise<Record<string, unknown>>;
  reset(key: string): Promise<Record<string, unknown>>;
};
