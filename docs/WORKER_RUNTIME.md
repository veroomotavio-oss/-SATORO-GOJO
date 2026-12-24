# Persistent worker runtime + gated integration executors

Status: **design + gated code only. No worker is deployed, no integration is
connected, nothing sends/publishes/charges.** This slice closes the free,
code-only part of checklist items 11 (background workers / retries /
recovery) and 12 (official integrations). The remaining parts need owner
accounts, credentials in a backend secret store, hosting, and device/account
testing — they stay unchecked until verified.

Code: `src/worker-runtime.mjs`, `src/integration-executors.mjs` (each with
`.d.mts` types and `node --test` suites). Both build on the existing
`src/operations.mjs` job/approval state machines and `src/integrations.mjs`
connection registry; they do not duplicate them.

## Worker runtime (`src/worker-runtime.mjs`)

### Job model

`createWorkerJob(...)` extends the operations job with:

- `kind`: `internal` (no external effect, e.g. build a report) or `external`.
- External jobs **must** carry: a known registry `integrationId`, the exact
  `approvalAction` scope (title/category/target/amount/businessId, as bound
  by `operations.createApprovalRequest`), and an `idempotencyKey`.
- Payloads with secret-like fields are rejected; credentials never live in
  job records.

### Gating (fail closed, before claiming)

`gateJobExecution(job, { approvalReceipt, connectionRecord, at })`:

| Situation | Result |
| --- | --- |
| Internal job | `allowed_internal` |
| Unknown integration | `blocked_unknown_integration` |
| Connection record missing, for another provider, unverified, or manual-only | `blocked_not_connected` |
| Approval receipt missing / pending / rejected / expired / scope changed | `blocked_no_approval` |
| Verified-connected **and** approved exact scope | `allowed` |

`runWorkerOnce(...)` gate-checks the earliest due external job **before
claiming it**: a blocked job stays `queued`, its attempts are untouched, and
the handler is never invoked. In production the receipt and connection
record must be loaded from trusted server-side stores (approval centre +
connection registry tables), never trusted from the job payload.

An external handler must return an `evidenceRef` (provider/message/payment
id). Without one the attempt **fails** — success is never faked. The same
rule is enforced by `store.complete(...)` for external jobs.

### Store contract + in-memory reference store

`WORKER_STORE_INTERFACE` / `assertJobStore(store)`:
`enqueue, get, list, claimJob, claimNext, heartbeat, complete, fail, cancel,
recoverExpired, deadLetters`.

`InMemoryJobStore` is the single-process reference implementation (tests /
local dev). Semantics every persistent store must preserve:

- **Enqueue** dedupes on `idempotencyKey` (returns the existing job with
  `duplicate: true`) and rejects duplicate job ids.
- **Claim** picks the earliest due `queued` job (`run_at`, then
  `created_at`), increments `attempts`, sets `worker_id`, a unique
  `claim_token`, `heartbeat_at`, and `lease_expires_at`. A claimed job cannot
  be claimed again.
- **Heartbeat** only by the claim owner (`worker_id` + `claim_token`), only
  before lease expiry; extends the lease.
- **Complete / fail** only by the claim owner before lease expiry.
  Fail = retry with exponential backoff (`run_at` pushed out) while attempts
  remain, otherwise `dead_letter` with `last_error` kept.
- **Recover expired**: `running` jobs past their lease (crashed worker) are
  requeued, or dead-lettered when attempts are exhausted.
- Returned jobs are copies; callers cannot mutate store state.

### Supabase table spec (persistent store — not yet applied)

`SUPABASE_WORKER_TABLE_SPEC` in code mirrors this. Apply via a migration when
the owner approves backend work; do not apply ad hoc.

```sql
create table if not exists public.gojo_worker_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  business_id text,
  type text not null,
  kind text not null check (kind in ('internal', 'external')),
  integration_id text,
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  approval_action jsonb,
  approval_receipt_id text,
  idempotency_key text,
  status text not null default 'queued'
    check (status in ('queued','running','succeeded','failed','dead_letter','cancelled')),
  attempts int not null default 0 check (attempts >= 0),
  max_attempts int not null default 3 check (max_attempts between 1 and 10),
  run_at timestamptz not null default now(),
  worker_id text,
  claim_token text,
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  last_error text,
  result jsonb,
  evidence_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- External jobs are unrepresentable without their gate inputs.
  constraint gojo_worker_jobs_external_gate check (
    kind = 'internal'
    or (integration_id is not null
        and approval_action is not null
        and approval_receipt_id is not null
        and idempotency_key is not null)
  ),
  -- A succeeded external job must carry provider evidence.
  constraint gojo_worker_jobs_external_evidence check (
    not (kind = 'external' and status = 'succeeded') or evidence_ref is not null
  )
);

create unique index if not exists gojo_worker_jobs_idempotency_idx
  on public.gojo_worker_jobs (user_id, idempotency_key)
  where idempotency_key is not null;
create index if not exists gojo_worker_jobs_due_idx
  on public.gojo_worker_jobs (status, run_at) where status = 'queued';
create index if not exists gojo_worker_jobs_lease_idx
  on public.gojo_worker_jobs (status, lease_expires_at) where status = 'running';
create index if not exists gojo_worker_jobs_owner_idx
  on public.gojo_worker_jobs (user_id, status, created_at desc);

alter table public.gojo_worker_jobs enable row level security;
-- Owner may read their jobs; all writes go through the backend worker
-- (service_role), mirroring gojo_workspaces / gojo_agent_runs.
drop policy if exists "Owners can read their GOJO worker jobs" on public.gojo_worker_jobs;
create policy "Owners can read their GOJO worker jobs"
  on public.gojo_worker_jobs for select
  to authenticated
  using ((select auth.uid()) = user_id);
revoke all on table public.gojo_worker_jobs from public, anon, authenticated, service_role;
grant select on public.gojo_worker_jobs to authenticated;
grant select, insert, update, delete on public.gojo_worker_jobs to service_role;
```

Atomic claim (one statement; `SKIP LOCKED` lets many workers poll safely):

```sql
update public.gojo_worker_jobs j
set status = 'running', attempts = j.attempts + 1,
    worker_id = $1, claim_token = $2, heartbeat_at = now(),
    started_at = now(), lease_expires_at = now() + $3::interval,
    updated_at = now()
where j.id = (
  select id from public.gojo_worker_jobs
  where status = 'queued' and run_at <= now()
  order by run_at, created_at
  for update skip locked
  limit 1
)
returning j.*;
```

Heartbeat / complete / fail are single `UPDATE ... WHERE id = $1 AND
status = 'running' AND worker_id = $2 AND claim_token = $3 AND
lease_expires_at > now()` statements; zero rows updated = lease lost, the
worker must stop and not report an effect. Recovery is a periodic
`UPDATE` of expired `running` rows to `queued` (backoff `run_at`) or
`dead_letter` when `attempts >= max_attempts`, matching
`operations.recoverStaleJobs`.

### Deployment notes (future, owner-gated)

- The worker process itself (hosting, scheduling loop calling
  `runWorkerOnce`, alerting on `dead_letter` via `operations.evaluateAlerts`)
  is **not** built or deployed by this slice. Free-tier hosting first; no
  paid service without owner approval.
- Approval receipts and connection records need their own owner-scoped
  tables (or workspace records promoted server-side) before external jobs
  can run; the worker loads them by id, it never trusts payload copies.
- Secrets (provider tokens/keys) live only in the backend secret store /
  provider OAuth, injected into transports at runtime — never in job rows,
  payloads, or this repo.

## Integration executors (`src/integration-executors.mjs`)

Six official-route executors, all `not_connected` by default:

| Provider | Actions | Approval category |
| --- | --- | --- |
| `whatsapp` | `send_message` (E.164 `to`, `body` or `templateName`) | account |
| `instagram` | `publish_post` (`caption`, https `mediaUrl`) | publish |
| `facebook` | `publish_post` (`message` and/or https `link`) | publish |
| `email` | `send_email` (`to`, `subject`, `body`) | account |
| `payments` (incl. M-Pesa) | `initiate_payment`, `refund_payment` (`amount`, ISO `currency`, refs) | spend |
| `shipping` | `create_shipment` (`recipientName`, `address`, `parcelWeightKg`) | spend |

`createIntegrationExecutor(providerId, { connectionRecord, transport })`
returns an executor whose `execute({ action, payload, approvalReceipt,
businessId, idempotencyKey, at })` resolves (never throws for gate/validation
outcomes) to one of:

- `invalid_payload` — validation failed (incl. secret-like fields); nothing called.
- `blocked_not_connected` — no verified connection record for this provider,
  or connected + approved but no official `transport` injected yet.
- `blocked_no_approval` — receipt missing/expired/scope-mismatched.
  `approvalActionFor(providerId, action, payload, businessId)` produces the
  exact scope the owner approves; changing target/amount voids it.
- `duplicate` — same idempotency key already executed in this process;
  returns the original `evidenceRef`, transport not called again.
- `failed` / `failed_no_evidence` — transport threw or returned no
  `evidenceRef`; `executed: false`, retryable with the **same** idempotency
  key so the provider can dedupe.
- `executed` — only with provider evidence: `executed: true`,
  `externalEffectConfirmed: true`, `evidenceRef` set.

Idempotency keys are deterministic per provider/action/payload
(`deriveIdempotencyKey`, key-order independent) or caller-supplied after a
charset/length check. The transport is the real official-API client, injected
only after the owner connects the account (WhatsApp Business Platform,
Meta Graph API, provider email API/OAuth, payment provider incl. M-Pesa
Daraja, courier API); this module contains no credentials and makes no
network calls itself.

## Verification

```sh
node --test src/worker-runtime.test.mjs src/integration-executors.test.mjs
```

Covered: external-job construction rules, gate ordering and scope/expiry
binding, claim/lease/heartbeat ownership, retry backoff + dead-letter,
expired-lease recovery, blocked jobs burning no attempts, evidence-required
completion, per-provider payload validation, deterministic idempotency,
duplicate suppression, and transport failure never reported as executed.
