-- Remove direct client write privileges. All workspace writes go through the
-- authenticated backend, which validates the Supabase user token and uses
-- the server-only service_role key. Keep authenticated SELECT for owner-scoped
-- reads protected by the existing RLS policy.
revoke insert, update on table public.gojo_workspaces from authenticated;
revoke all on sequence public.gojo_workspaces_id_seq from authenticated;
grant select on table public.gojo_workspaces to authenticated;

-- Preserve the backend's server-side read/write path.
grant select, insert, update on table public.gojo_workspaces to service_role;
grant usage, select on sequence public.gojo_workspaces_id_seq to service_role;
