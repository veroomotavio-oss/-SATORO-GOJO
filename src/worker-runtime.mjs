// Persistent worker runtime — design + gated execution core.
// Free/code-only slice: this module defines the job store contract, an
// in-memory reference store, and the claim/lease/heartbeat/retry/dead-letter
// loop a real persistent worker (see docs/WORKER_RUNTIME.md) must implement.
// Nothing here runs on a schedule by itself, connects an integration, or
// performs an external effect: an external job is refused unless BOTH a
// verified-connected integration record AND an approval receipt bound to the
// job's exact action scope are presented. Blocked jobs are never claimed, so
// a missing approval/connection never burns a retry attempt.

import {
  createJob, transitionJob, dueJobs, recoverStaleJobs, canExecuteWithApproval, checksum,
} from './operations.mjs';
import { connectionStatus, getIntegration, findSecretKeys } from './integrations.mjs';

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const nowIso = (v) => {
  const d = new Date(v ?? Date.now());
  if (Number.isNaN(d.getTime())) throw new TypeError('A valid date is required');
  return d.toISOString();
};
const reqString = (v, name) => {
  if (typeof v !== 'string' || v.trim().length === 0) throw new TypeError(`${name} is required`);
  return v.trim();
};
const clone = (v) => (v == null ? v : structuredClone(v));

export const WORKER_JOB_KINDS = Object.freeze(['internal', 'external']);
export const WORKER_BLOCK_CODES = Object.freeze([
  'blocked_no_approval', 'blocked_not_connected', 'blocked_unknown_integration',
]);

/** Methods every persistent job store (Supabase or other) must provide. */
export const WORKER_STORE_INTERFACE = Object.freeze([
  'enqueue', 'get', 'list', 'claimJob', 'claimNext', 'heartbeat',
  'complete', 'fail', 'cancel', 'recoverExpired', 'deadLetters',
]);

export function assertJobStore(store) {
  const missing = WORKER_STORE_INTERFACE.filter((m) => !store || typeof store[m] !== 'function');
  if (missing.length) throw new TypeError(`Job store is missing methods: ${missing.join(', ')}`);
  return true;
}

/**
 * Create a worker job. External jobs must name a registry integration, carry
 * the exact approval action scope (title/category/target/amount/businessId,
 * as bound by operations.createApprovalRequest) and an idempotency key, so a
 * retried claim can never double-send/double-charge. Payloads must never
 * contain secret-like fields; credentials live in the backend secret store.
 */
export function createWorkerJob({
  id, type, kind = 'internal', integrationId = null, approvalAction = null,
  idempotencyKey = null, payload = {}, runAt, maxAttempts = 3, businessId = null, createdAt,
} = {}) {
  if (!WORKER_JOB_KINDS.includes(kind)) throw new TypeError(`kind must be one of: ${WORKER_JOB_KINDS.join(', ')}`);
  const secretKeys = findSecretKeys(payload);
  if (secretKeys.length) throw new TypeError(`job payload must not contain secret-like fields: ${secretKeys.join(', ')}`);
  if (kind === 'external') {
    if (!getIntegration(integrationId)) throw new TypeError(`external job requires a known integrationId, got: ${integrationId}`);
    if (!isRecord(approvalAction)) throw new TypeError('external job requires an approvalAction scope');
    reqString(approvalAction.title, 'approvalAction.title');
    reqString(idempotencyKey, 'external job idempotencyKey');
  }
  const job = createJob({ id, type, payload, runAt, maxAttempts, businessId, createdAt });
  return {
    ...job,
    kind,
    integrationId: kind === 'external' ? integrationId : null,
    approvalAction: kind === 'external'
      ? { businessId: businessId ?? null, ...clone(approvalAction) }
      : null,
    idempotencyKey: idempotencyKey ?? null,
    workerId: null,
    claimToken: null,
    heartbeatAt: null,
    result: null,
    evidenceRef: null,
    blockedReason: null,
  };
}

/**
 * Gate check for executing a job. Internal jobs need no gate. External jobs
 * fail closed: unknown integration, unverified/mismatched connection record,
 * or a missing/expired/scope-mismatched approval receipt all block. In
 * production the receipt and connection record must be loaded from trusted
 * server-side stores, never trusted from the job payload itself.
 */
export function gateJobExecution(job, { approvalReceipt = null, connectionRecord = null, at } = {}) {
  if (!isRecord(job)) return { allowed: false, code: 'blocked_no_approval', reason: 'invalid_job' };
  if (job.kind !== 'external') return { allowed: true, code: 'allowed_internal', reason: 'internal job; no external effect' };
  if (!getIntegration(job.integrationId)) {
    return { allowed: false, code: 'blocked_unknown_integration', reason: `unknown integration: ${job.integrationId}` };
  }
  if (!isRecord(connectionRecord) || connectionRecord.providerId !== job.integrationId
    || connectionStatus(connectionRecord).state !== 'connected') {
    return { allowed: false, code: 'blocked_not_connected', reason: `${job.integrationId} is not verified-connected` };
  }
  const approval = canExecuteWithApproval(approvalReceipt, job.approvalAction ?? {}, at);
  if (!approval.allowed) {
    return { allowed: false, code: 'blocked_no_approval', reason: approval.reason };
  }
  return { allowed: true, code: 'allowed', reason: 'connected integration and approved exact scope' };
}

/**
 * In-memory reference store. Single-process only (claims are atomic because
 * JS runs them to completion); it exists for tests and local development.
 * The persistent implementation must provide the same interface backed by
 * the Supabase table in docs/WORKER_RUNTIME.md, claiming with
 * SELECT ... FOR UPDATE SKIP LOCKED.
 */
export class InMemoryJobStore {
  #jobs = new Map();
  #claimSeq = 0;

  enqueue(job) {
    if (!isRecord(job) || !job.id || !job.type) throw new TypeError('enqueue requires a worker job');
    if (this.#jobs.has(job.id)) throw new TypeError(`duplicate job id: ${job.id}`);
    if (job.idempotencyKey) {
      const existing = [...this.#jobs.values()].find((j) => j.idempotencyKey === job.idempotencyKey);
      if (existing) return { job: clone(existing), duplicate: true };
    }
    this.#jobs.set(job.id, clone(job));
    return { job: clone(job), duplicate: false };
  }

  get(id) {
    return clone(this.#jobs.get(id) ?? null);
  }

  list({ status = null, kind = null } = {}) {
    return [...this.#jobs.values()]
      .filter((j) => (status == null || j.status === status) && (kind == null || j.kind === kind))
      .map(clone);
  }

  deadLetters() {
    return this.list({ status: 'dead_letter' });
  }

  #claim(job, workerId, at, leaseMs) {
    const when = nowIso(at);
    const claimed = transitionJob(job, 'running', { at: when, leaseMinutes: leaseMs / 60_000 });
    this.#claimSeq += 1;
    claimed.workerId = workerId;
    claimed.claimToken = `claim-${this.#claimSeq}-${checksum(`${job.id}|${workerId}|${when}|${this.#claimSeq}`)}`;
    claimed.heartbeatAt = when;
    claimed.blockedReason = null;
    this.#jobs.set(job.id, claimed);
    return clone(claimed);
  }

  /** Claim one specific due job; returns null if it is not claimable. */
  claimJob(id, { workerId, at, leaseMs = 15 * 60_000 } = {}) {
    reqString(workerId, 'workerId');
    const job = this.#jobs.get(id);
    if (!job || job.status !== 'queued' || Date.parse(job.runAt) > Date.parse(nowIso(at))) return null;
    return this.#claim(job, workerId, at, leaseMs);
  }

  /** Claim the earliest due job (runAt, then createdAt). Null when none due. */
  claimNext({ workerId, at, leaseMs = 15 * 60_000, kind = null } = {}) {
    reqString(workerId, 'workerId');
    const due = dueJobs([...this.#jobs.values()], at)
      .filter((j) => kind == null || j.kind === kind)
      .sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt)
        || Date.parse(a.createdAt) - Date.parse(b.createdAt));
    return due.length ? this.#claim(due[0], workerId, at, leaseMs) : null;
  }

  #leasedJob(id, workerId, claimToken, at) {
    const job = this.#jobs.get(id);
    if (!job || job.status !== 'running') return { error: 'job_not_running' };
    if (job.workerId !== workerId || job.claimToken !== claimToken) return { error: 'lease_not_owned' };
    if (job.leaseExpiresAt && Date.parse(job.leaseExpiresAt) <= Date.parse(nowIso(at))) return { error: 'lease_expired' };
    return { job };
  }

  /** Extend the lease. Only the claim owner, only before expiry. */
  heartbeat(id, { workerId, claimToken, at, leaseMs = 15 * 60_000 } = {}) {
    const { job, error } = this.#leasedJob(id, workerId, claimToken, at);
    if (error) return { ok: false, reason: error };
    const when = nowIso(at);
    job.heartbeatAt = when;
    job.leaseExpiresAt = new Date(Date.parse(when) + leaseMs).toISOString();
    return { ok: true, job: clone(job) };
  }

  complete(id, { workerId, claimToken, at, result = null, evidenceRef = null } = {}) {
    const { job, error } = this.#leasedJob(id, workerId, claimToken, at);
    if (error) return { ok: false, reason: error };
    if (job.kind === 'external' && !(typeof evidenceRef === 'string' && evidenceRef.trim())) {
      return { ok: false, reason: 'external_completion_requires_evidence_ref' };
    }
    const done = transitionJob(job, 'succeeded', { at });
    done.result = clone(result);
    done.evidenceRef = evidenceRef ?? null;
    done.workerId = null;
    done.claimToken = null;
    this.#jobs.set(id, done);
    return { ok: true, job: clone(done) };
  }

  /** Fail the current attempt: retry with backoff, or dead-letter when spent. */
  fail(id, { workerId, claimToken, at, error = null, backoffBaseSeconds = 60 } = {}) {
    const { job, error: leaseError } = this.#leasedJob(id, workerId, claimToken, at);
    if (leaseError) return { ok: false, reason: leaseError };
    const next = transitionJob(job, 'failed', { at, error, backoffBaseSeconds });
    next.workerId = null;
    next.claimToken = null;
    this.#jobs.set(id, next);
    return { ok: true, job: clone(next), deadLettered: next.status === 'dead_letter' };
  }

  cancel(id, { at } = {}) {
    const job = this.#jobs.get(id);
    if (!job) return { ok: false, reason: 'job_not_found' };
    if (job.status === 'running') return { ok: false, reason: 'job_running' };
    if (!['queued', 'failed'].includes(job.status)) return { ok: false, reason: `job_${job.status}` };
    const cancelled = transitionJob(job, 'cancelled', { at });
    this.#jobs.set(id, cancelled);
    return { ok: true, job: clone(cancelled) };
  }

  /** Requeue (or dead-letter) jobs whose worker lease expired — crash recovery. */
  recoverExpired(at) {
    const before = [...this.#jobs.values()];
    const recovered = recoverStaleJobs(before, at);
    const changed = [];
    recovered.forEach((job, i) => {
      if (job !== before[i]) {
        const next = { ...job, workerId: null, claimToken: null };
        this.#jobs.set(job.id, next);
        changed.push(clone(next));
      }
    });
    return changed;
  }
}

/**
 * Run at most one due job. External jobs are gate-checked BEFORE claiming:
 * a blocked job stays queued with its attempts untouched and the handler is
 * never invoked. An external handler must return an evidenceRef (provider /
 * message id); without one the attempt fails rather than faking success.
 * `approvalReceiptFor(job)` / `connectionRecordFor(job)` load the trusted
 * records for that job (sync or async).
 */
export async function runWorkerOnce({
  store, workerId, handlers = {}, approvalReceiptFor = null, connectionRecordFor = null,
  at, leaseMs = 15 * 60_000, backoffBaseSeconds = 60,
} = {}) {
  assertJobStore(store);
  reqString(workerId, 'workerId');
  const when = nowIso(at);
  store.recoverExpired(when);
  const due = dueJobs(store.list(), when)
    .sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt)
      || Date.parse(a.createdAt) - Date.parse(b.createdAt));
  if (!due.length) return { status: 'idle', executed: false, job: null };

  const candidate = due[0];
  if (candidate.kind === 'external') {
    const [approvalReceipt, connectionRecord] = await Promise.all([
      approvalReceiptFor ? approvalReceiptFor(clone(candidate)) : null,
      connectionRecordFor ? connectionRecordFor(clone(candidate)) : null,
    ]);
    const gate = gateJobExecution(candidate, { approvalReceipt, connectionRecord, at: when });
    if (!gate.allowed) {
      return { status: gate.code, executed: false, reason: gate.reason, job: clone(candidate) };
    }
  }

  const claimed = store.claimJob(candidate.id, { workerId, at: when, leaseMs });
  if (!claimed) return { status: 'idle', executed: false, job: null }; // lost the claim race
  const lease = { workerId, claimToken: claimed.claimToken };
  const handler = handlers[claimed.type];
  if (typeof handler !== 'function') {
    const failed = store.fail(claimed.id, {
      ...lease, at: when, error: `no handler registered for job type: ${claimed.type}`, backoffBaseSeconds,
    });
    return { status: failed.deadLettered ? 'dead_letter' : 'failed', executed: false, job: failed.job };
  }
  try {
    const output = await handler(clone(claimed), {
      heartbeat: (heartbeatAt) => store.heartbeat(claimed.id, { ...lease, at: heartbeatAt ?? when, leaseMs }),
      idempotencyKey: claimed.idempotencyKey,
    });
    const evidenceRef = isRecord(output) ? output.evidenceRef ?? null : null;
    if (claimed.kind === 'external' && !(typeof evidenceRef === 'string' && evidenceRef.trim())) {
      const failed = store.fail(claimed.id, {
        ...lease, at: when, error: 'external handler returned no evidenceRef; success not claimed', backoffBaseSeconds,
      });
      return { status: failed.deadLettered ? 'dead_letter' : 'failed', executed: false, reason: 'no_evidence_ref', job: failed.job };
    }
    const done = store.complete(claimed.id, {
      ...lease, at: when, result: isRecord(output) ? output.result ?? output : output ?? null, evidenceRef,
    });
    if (!done.ok) return { status: 'failed', executed: false, reason: done.reason, job: store.get(claimed.id) };
    return { status: 'succeeded', executed: true, job: done.job };
  } catch (err) {
    const failed = store.fail(claimed.id, {
      ...lease, at: when, error: err instanceof Error ? err.message : String(err), backoffBaseSeconds,
    });
    return {
      status: failed.deadLettered ? 'dead_letter' : 'failed',
      executed: false, reason: failed.ok ? undefined : failed.reason, job: failed.job ?? store.get(claimed.id),
    };
  }
}

/** Supabase table contract for the persistent store (full DDL in the doc). */
export const SUPABASE_WORKER_TABLE_SPEC = Object.freeze({
  table: 'public.gojo_worker_jobs',
  ownerColumn: 'user_id',
  statusValues: Object.freeze(['queued', 'running', 'succeeded', 'failed', 'dead_letter', 'cancelled']),
  columns: Object.freeze([
    'id uuid primary key', 'user_id uuid not null references auth.users',
    'business_id text', 'type text not null', "kind text not null check (kind in ('internal','external'))",
    'integration_id text', 'payload jsonb not null', 'approval_action jsonb',
    'approval_receipt_id text', 'idempotency_key text',
    "status text not null default 'queued'", 'attempts int not null default 0',
    'max_attempts int not null default 3', 'run_at timestamptz not null',
    'worker_id text', 'claim_token text', 'lease_expires_at timestamptz',
    'heartbeat_at timestamptz', 'started_at timestamptz', 'finished_at timestamptz',
    'last_error text', 'result jsonb', 'evidence_ref text',
    'created_at timestamptz not null default now()', 'updated_at timestamptz not null default now()',
  ]),
  uniqueIndexes: Object.freeze([
    'unique (user_id, idempotency_key) where idempotency_key is not null',
  ]),
  indexes: Object.freeze([
    '(status, run_at) where status = \'queued\'',
    '(status, lease_expires_at) where status = \'running\'',
    '(user_id, status, created_at desc)',
  ]),
  claimStrategy: 'UPDATE ... WHERE id = (SELECT id ... WHERE status=\'queued\' AND run_at <= now() ORDER BY run_at, created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *',
  rls: 'RLS enabled; owner SELECT only for authenticated; all writes service_role (backend worker) only; no anon access',
  secretsStoredHere: false,
});
