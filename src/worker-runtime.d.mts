export const WORKER_JOB_KINDS: readonly string[];
export const WORKER_BLOCK_CODES: readonly string[];
export const WORKER_STORE_INTERFACE: readonly string[];
export function assertJobStore(store: unknown): true;
export interface WorkerJob {
  id: string; type: string; kind: string; status: string;
  attempts: number; maxAttempts: number; runAt: string;
  integrationId: string | null; idempotencyKey: string | null;
  workerId: string | null; claimToken: string | null;
  evidenceRef: string | null; [k: string]: unknown;
}
export function createWorkerJob(input: {
  id: string; type: string; kind?: string; integrationId?: string | null;
  approvalAction?: Record<string, unknown> | null; idempotencyKey?: string | null;
  payload?: Record<string, unknown>; runAt?: string; maxAttempts?: number;
  businessId?: string | null; createdAt?: string;
}): WorkerJob;
export function gateJobExecution(
  job: WorkerJob,
  opts?: { approvalReceipt?: Record<string, unknown> | null; connectionRecord?: Record<string, unknown> | null; at?: string },
): { allowed: boolean; code: string; reason: string };
export class InMemoryJobStore {
  enqueue(job: WorkerJob): { job: WorkerJob; duplicate: boolean };
  get(id: string): WorkerJob | null;
  list(filter?: { status?: string | null; kind?: string | null }): WorkerJob[];
  deadLetters(): WorkerJob[];
  claimJob(id: string, opts: { workerId: string; at?: string; leaseMs?: number }): WorkerJob | null;
  claimNext(opts: { workerId: string; at?: string; leaseMs?: number; kind?: string | null }): WorkerJob | null;
  heartbeat(id: string, opts: { workerId: string; claimToken: string; at?: string; leaseMs?: number }): { ok: boolean; reason?: string; job?: WorkerJob };
  complete(id: string, opts: { workerId: string; claimToken: string; at?: string; result?: unknown; evidenceRef?: string | null }): { ok: boolean; reason?: string; job?: WorkerJob };
  fail(id: string, opts: { workerId: string; claimToken: string; at?: string; error?: string | null; backoffBaseSeconds?: number }): { ok: boolean; reason?: string; job?: WorkerJob; deadLettered?: boolean };
  cancel(id: string, opts?: { at?: string }): { ok: boolean; reason?: string; job?: WorkerJob };
  recoverExpired(at?: string): WorkerJob[];
}
export function runWorkerOnce(opts: {
  store: InMemoryJobStore; workerId: string;
  handlers?: Record<string, (job: WorkerJob, ctx: { heartbeat: (at?: string) => unknown; idempotencyKey: string | null }) => Promise<unknown>>;
  approvalReceiptFor?: ((job: WorkerJob) => unknown) | null;
  connectionRecordFor?: ((job: WorkerJob) => unknown) | null;
  at?: string; leaseMs?: number; backoffBaseSeconds?: number;
}): Promise<{ status: string; executed: boolean; reason?: string; job: WorkerJob | null }>;
export const SUPABASE_WORKER_TABLE_SPEC: Readonly<Record<string, unknown>>;
