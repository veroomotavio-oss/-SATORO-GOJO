-- Item 7: persistent worker jobs + heartbeats (free GitHub Actions poller).
-- Owner runs this once in Supabase SQL Editor. Safe to re-run.
create table if not exists public.gojo_worker_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  business_id text,
  type text not null,
  kind text not null check (kind in ('internal', 'external')),
  integration_id text,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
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
  constraint gojo_worker_jobs_external_gate check (
    kind = 'internal'
    or (integration_id is not null and approval_action is not null
        and approval_receipt_id is not null and idempotency_key is not null)
  ),
  constraint gojo_worker_jobs_external_evidence check (
    not (kind = 'external' and status = 'succeeded') or evidence_ref is not null
  )
);
create unique index if not exists gojo_worker_jobs_idempotency_idx
  on public.gojo_worker_jobs (user_id, idempotency_key) where idempotency_key is not null;
create index if not exists gojo_worker_jobs_due_idx
  on public.gojo_worker_jobs (status, run_at) where status = 'queued';
create index if not exists gojo_worker_jobs_lease_idx
  on public.gojo_worker_jobs (status, lease_expires_at) where status = 'running';
create index if not exists gojo_worker_jobs_owner_idx
  on public.gojo_worker_jobs (user_id, status, created_at desc);
alter table public.gojo_worker_jobs enable row level security;
drop policy if exists "Owners can read their GOJO worker jobs" on public.gojo_worker_jobs;
create policy "Owners can read their GOJO worker jobs"
  on public.gojo_worker_jobs for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on table public.gojo_worker_jobs from public, anon, authenticated, service_role;
grant select on public.gojo_worker_jobs to authenticated;
grant select, insert, update, delete on public.gojo_worker_jobs to service_role;

create table if not exists public.gojo_worker_heartbeats (
  worker_id text primary key,
  last_seen_at timestamptz not null default now(),
  jobs_done int not null default 0
);
alter table public.gojo_worker_heartbeats enable row level security;
revoke all on table public.gojo_worker_heartbeats from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.gojo_worker_heartbeats to service_role;

-- Verify (expect both table names):
-- select tablename from pg_tables where tablename like 'gojo_worker%';
-- Queue one internal heartbeat test job for the owner account:
-- insert into public.gojo_worker_jobs (user_id, type, kind)
-- select id, 'heartbeat', 'internal' from auth.users where email = 'veroomotavio@gmail.com';
