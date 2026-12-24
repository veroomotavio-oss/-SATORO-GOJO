export declare function canonicalJson(value: unknown): string;
export declare function fullPayloadHash(value: unknown): string;
export declare function createBoundApproval(input: {
  id: string; action: Record<string, unknown>; payload?: Record<string, unknown>;
  requestedBy: string; ownerId: string; at?: string; expiresAt?: string | null;
}): Record<string, unknown>;
export declare function decideBoundApproval(
  request: Record<string, unknown>,
  input: { decision: string; decidedBy: string; at?: string },
): Record<string, unknown>;
export declare function consumeBoundApproval(
  request: Record<string, unknown>,
  input: { action: Record<string, unknown>; payload?: Record<string, unknown>; at?: string },
): { allowed: boolean; reason: string; receipt?: Record<string, unknown> };
export declare function accountScopedKey(accountId: string, key: string): string;
export declare function assertWorkspaceAccount(
  workspace: unknown, accountId: string,
): { ok: boolean; reason: string };
export declare function scopeWorkspaceToAccount<T extends Record<string, unknown>>(workspace: T, accountId: string): T;
export declare function selectNextRunnableJob(
  jobs: unknown[],
  options?: { at?: string; isBlocked?: (job: Record<string, unknown>) => boolean; agingWindowMs?: number },
): Record<string, unknown> | null;
export declare function leaseState(
  job: unknown, options?: { at?: string; maxSkewMs?: number },
): { state: string; msLeft?: number };
export declare function wrapAsyncJobStore(store: Record<string, unknown>): Readonly<Record<string, (...args: unknown[]) => Promise<unknown>>>;
export declare const EXECUTOR_PAYLOAD_ALLOWLISTS: Readonly<Record<string, readonly string[]>>;
export declare function sanitizeExecutorPayload(
  providerId: string, action: string, payload: unknown,
): { ok: boolean; errors: string[]; payload: Record<string, unknown> | null };
export declare function idempotencyFingerprint(input: {
  accountId: string; businessId?: string | null; providerId: string; action: string;
  payload?: Record<string, unknown>;
}): string;
export declare function assertConnectionBinding(
  connectionRecord: unknown, input?: { accountId?: string; businessId?: string | null },
): { ok: boolean; reason: string };
export declare function createTombstone(input: {
  collection: string; id: string; at?: string; deletedBy?: string | null;
}): Record<string, unknown>;
export declare function applyTombstones(
  collections: Record<string, unknown[]>, tombstones: unknown[],
): Record<string, unknown[]>;
export declare function mergeTombstones(a: unknown[], b: unknown[]): Record<string, unknown>[];
export declare function createSerialQueue(): Readonly<{
  enqueue: <T>(task: () => Promise<T> | T) => Promise<T>;
  pendingCount: () => number;
}>;
export declare const WORKSPACE_COLLECTIONS: readonly string[];
export declare function validateWorkspacePayload(
  data: unknown, options?: { maxBytes?: number; maxRecordsPerCollection?: number },
): { ok: boolean; errors: string[] };
export declare function minimalHealth(): { ok: boolean; service: string };
export declare function proxyAwareClientKey(input?: {
  remoteAddress?: string; headers?: Record<string, string>; trustedProxies?: string[];
}): string;
export declare const HARDENING_STATUS: Readonly<{
  status: string; implemented: readonly string[]; stillBlocked: readonly string[];
}>;
