-- Add optimistic concurrency control for cloud workspace writes.
-- Existing workspace JSON is preserved; existing rows receive revision 1.
alter table public.gojo_workspaces
  add column if not exists revision bigint not null default 1;

do $gojo$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'gojo_workspaces_revision_positive'
       and conrelid = 'public.gojo_workspaces'::regclass
  ) then
    alter table public.gojo_workspaces
      add constraint gojo_workspaces_revision_positive check (revision > 0);
  end if;
end;
$gojo$;

drop policy if exists "Owners can insert their GOJO workspace" on public.gojo_workspaces;
drop policy if exists "Owners can update their GOJO workspace" on public.gojo_workspaces;

revoke all on table public.gojo_workspaces from public, anon, authenticated, service_role;
grant select on table public.gojo_workspaces to authenticated;
grant select, insert, update on table public.gojo_workspaces to service_role;

revoke all on sequence public.gojo_workspaces_id_seq from public, anon, authenticated, service_role;
grant usage, select on sequence public.gojo_workspaces_id_seq to service_role;

create or replace function public.gojo_save_workspace(
  p_user_id uuid,
  p_data jsonb,
  p_expected_revision bigint
)
returns table(data jsonb, updated_at timestamptz, revision bigint)
language plpgsql
security invoker
set search_path = ''
as $gojo$
begin
  if p_user_id is null or p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'A user and workspace JSON object are required.';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'A non-negative expected revision is required.';
  end if;

  if p_expected_revision = 0 then
    insert into public.gojo_workspaces (user_id, data, updated_at, revision)
    values (p_user_id, p_data, now(), 1)
    on conflict (user_id) do nothing;
  else
    update public.gojo_workspaces as workspace
       set data = p_data,
           updated_at = now(),
           revision = workspace.revision + 1
     where workspace.user_id = p_user_id
       and workspace.revision = p_expected_revision;
  end if;

  if not found then
    return;
  end if;

  return query
    select workspace.data, workspace.updated_at, workspace.revision
      from public.gojo_workspaces as workspace
     where workspace.user_id = p_user_id;
end;
$gojo$;

revoke all on function public.gojo_save_workspace(uuid, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.gojo_save_workspace(uuid, jsonb, bigint) to service_role;

notify pgrst, 'reload schema';
