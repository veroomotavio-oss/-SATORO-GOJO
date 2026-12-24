# SATORO GOJO — cloud workspace revision migration

## Purpose

Cloud workspace saves now use optimistic concurrency control. Each device reads a numeric revision and must submit that exact revision when saving. A stale device receives HTTP 409 instead of overwriting a newer cloud copy.

## Required rollout order

1. Take a current Supabase backup before changing the schema.
2. Open the Supabase SQL Editor for the SATORO GOJO project.
3. Review and run the complete `backend/supabase/schema.sql` file from the same Git commit as this change. It adds the `revision` column (existing rows receive revision 1) creates the atomic `gojo_save_workspace` RPC, and removes direct insert/update permissions for the `authenticated` role so authenticated PostgREST clients cannot bypass revision checks. Authenticated users retain read-only table access; the backend service role performs writes through the RPC.
4. Confirm the SQL editor reports success. Do not deploy the updated backend before this migration is applied: the new backend selects the revision column and calls the RPC.
5. Deploy the matching backend and web/app code together from the merged commit.
6. Test with two signed-in clients: both read the same revision; save from client A; then confirm client B's stale save receives HTTP 409 and does not change A's cloud data.
7. Verify a current-revision save succeeds and increments the revision.

## Conflict behavior

- HTTP 409 means another save has changed the cloud revision since this device last read it.
- The app stops automatic cloud writes and shows a conflict warning for both stale-revision races and same-record offline edits.
- During initial sync, local and remote records with the same ID but different content are treated as conflicts. The app does not choose a winner or upload the merged snapshot; local data stays on the device and remote data stays in cloud storage.
- Non-conflicting local-only and remote-only records are merged. The app does not automatically overwrite a differing record with the same ID.
- Do not clear app storage, uninstall the app, or sign out of the conflicted device until its local-only changes have been safely reconciled with the cloud copy.
- This change prevents silent stale overwrites. It does not yet provide an automatic field-by-field merge UI; that remains follow-up work.

## Compatibility and safety

- Existing workspace rows are preserved; the migration does not delete or rewrite their JSON data.
- New workspace rows start at revision 1. A missing workspace is represented to the client as revision 0 and can be created only if no row already exists.
- The backend derives `user_id` from the validated Supabase access token. It does not accept a client-supplied owner ID.
- The RPC is executable only by `service_role`; its user ID is supplied by the backend after Supabase token verification.
- The RPC uses SECURITY INVOKER with an empty search_path, not SECURITY DEFINER. The backend service role already has the narrowly granted table/sequence privileges it needs; this avoids running the public RPC with the function owner's elevated privileges.
- Older app versions that omit `expectedRevision` will receive HTTP 400 for cloud workspace saves. Update clients together with the backend.
- Never copy Supabase service-role keys or other secrets into this repository.

## Live migration record

The connected SATORO GOJO Supabase project has these migrations applied:
- `20261224061318_revoke_direct_workspace_client_writes`
- `20261224061817_add_revision_guarded_workspace_rpc`

The second migration was applied as an additive change after read-only inspection confirmed the workspace table had zero rows. It adds the positive revision column/check and the service-role-only `gojo_save_workspace` RPC; it does not delete or rewrite workspace JSON. The exact SQL is committed under `backend/supabase/migrations/`.

Post-migration verification confirmed:
- `revision` is NOT NULL with a default and a positive-value constraint.
- Authenticated users retain SELECT but have no INSERT/UPDATE or sequence USAGE.
- `service_role` retains the required table and sequence privileges.
- The RPC is executable only by `service_role`, is SECURITY INVOKER, and has an empty search_path.
- The live workspace table still contains zero rows.
- Supabase security, performance and health checks complete; only an informational unused-index finding remains.

A full database backup was not created through the connected tooling. The workspace table had zero rows at the time of migration, and the schema definition is preserved in this repository. For any future production schema change involving existing user data, take and verify a current backup first.

## Automated verification

The backend regression test added with this change uses a mocked Supabase service to verify:
- A stale revision is rejected with HTTP 409.
- The stale request leaves the existing cloud record unchanged.
- A current revision succeeds and increments the revision.
- Replaying the old revision is rejected.
- Two concurrent writes using the same revision produce one success and one conflict.

Mocked tests do not replace a real two-device concurrency, offline recovery and cross-user isolation test against the deployed app and migrated database.
