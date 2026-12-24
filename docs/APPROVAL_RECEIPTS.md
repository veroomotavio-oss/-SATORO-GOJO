# Approval receipts (backend)

Status: code + tests in PR #25. NOT DONE for production until owner actions below.

- `src/approval-receipts.mjs`: payload-hash bound, single-use consume,
  owner != requester, only owner decides, expiry, HMAC-SHA256 signature.
- Without `APPROVAL_SIGNING_SECRET` in backend env, receipts are unsigned
  and `consume()` refuses (`unsigned_no_signing_secret`). Unsigned receipts
  must never authorize DM/post/payment/external actions.
- Supabase table SQL exported as `APPROVAL_RECEIPTS_TABLE_SQL`
  (`gojo_approval_receipts`, RLS on, no client write policy; backend
  service-role writes only).

## Owner actions (basic yes each)
1. Run table SQL in Supabase SQL editor.
2. Set `APPROVAL_SIGNING_SECRET` (long random) in Render env only. Never in chat/GitHub.
3. Approve redeploy; then test request -> owner approve -> consume once -> replay refused.
