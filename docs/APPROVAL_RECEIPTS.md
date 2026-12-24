# Approval receipts (backend) — item 2

Status: code + SQL + tests in PR #25. NOT DONE until owner runs the SQL
below and the secret is verified live. Item 1 (Supabase env on Render) is
done: live `/health` returned `cloudConfigured: true` on 2026-12-24.

- `src/approval-receipts.mjs`: payload-hash bound, single-use consume,
  owner != requester, only owner decides, expiry, HMAC-SHA256 signature.
- Without `APPROVAL_SIGNING_SECRET` (>= 32 chars) in backend env, receipts
  are unsigned and `consume()` refuses (`unsigned_no_signing_secret`).
  Unsigned receipts must never authorize DM/post/payment/external actions.
- `/health` and `/api/status` report `approvalSigningConfigured` (boolean
  only, never the value) so the owner can verify the secret is set.
  Note: this flag appears only after a redeploy of PR #25 code; the live
  backend still runs the pre-PR commit, so its absence today proves nothing.
- SQL file (single source, exported as `APPROVAL_RECEIPTS_TABLE_SQL`):
  `backend/supabase/migrations/20261224161038_add_approval_receipts.sql`
  Table `gojo_approval_receipts`, RLS on, owner-only read policy, no client
  insert/update/delete (backend service role writes only), idempotent.

## Owner step-by-step (basic yes each)
1. Open Supabase Dashboard, open the project, left menu: SQL Editor.
2. Click "New query".
3. Copy the WHOLE SQL file above, paste it into the editor, click Run.
   (It contains no secrets. Safe to run again if unsure.)
4. Success looks like: last result row says
   `gojo_approval_receipts ready` with `rls_enabled = true`.
   If you see a red error instead, screenshot it (no keys visible) and stop.
5. Secret: if `APPROVAL_SIGNING_SECRET` was already added as a Render
   Environment Variable during item 1, do nothing. If not: Render >
   satoro-gojo-backend > Environment > Add Environment Variable:
   name `APPROVAL_SIGNING_SECRET`, value = a long random password you make
   (40+ letters/numbers), Save. Never paste the value in chat or GitHub.
6. Say "SQL done" in chat. Do not redeploy yet — redeploy is item 3 and
   needs its own yes. After that redeploy, `/health` must show
   `approvalSigningConfigured: true`; only then is item 2 finished,
   followed by a live request -> approve -> consume-once -> replay-refused test.
