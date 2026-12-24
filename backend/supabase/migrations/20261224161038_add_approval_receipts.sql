-- SATORO GOJO item 2: approval receipts table.
-- Owner: copy this WHOLE file into Supabase Dashboard > SQL Editor > New query, then Run.
-- Safe to run again (idempotent). Contains no secrets.
create table if not exists public.gojo_approval_receipts (
  id uuid primary key,
  action text not null,
  payload_hash text not null,
  requester_id uuid not null,
  owner_id uuid not null,
  status text not null check (status in ('pending','approved','declined','expired','consumed')),
  signature text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  decided_by uuid,
  consumed_at timestamptz,
  constraint gojo_approval_owner_differs check (owner_id <> requester_id),
  constraint gojo_approval_consumed_consistent check (
    (status = 'consumed') = (consumed_at is not null)
  )
);

alter table public.gojo_approval_receipts enable row level security;

-- Owner can read own receipts. No client insert/update/delete policy:
-- writes happen only through the backend service role.
drop policy if exists gojo_approval_owner_read on public.gojo_approval_receipts;
create policy gojo_approval_owner_read
  on public.gojo_approval_receipts
  for select
  to authenticated
  using (auth.uid() = owner_id);

revoke insert, update, delete on public.gojo_approval_receipts from anon, authenticated;
grant select on public.gojo_approval_receipts to authenticated;

create index if not exists gojo_approval_owner_status_idx
  on public.gojo_approval_receipts (owner_id, status, created_at desc);

-- Verification: this last query should return 1 row, rls_enabled = true.
select 'gojo_approval_receipts ready' as result,
       relrowsecurity as rls_enabled
from pg_class
where oid = 'public.gojo_approval_receipts'::regclass;
