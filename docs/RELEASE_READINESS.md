# Release readiness (maximum batch continuation)

Status: **NOT DONE** until every gate is verified true.

Added `src/release-readiness.mjs` (+types/tests), wired into `app/modules.tsx`
RELEASE READINESS panel. Aggregates real `moduleRecords` + workspace approvals/tasks
with owner-verified checks via the big-batch release gate and owner action list.

Rules enforced by tests:
- Default state NOT_DONE, owner actions listed, no fake integration/revenue claims.
- Integrations gate requires BOTH the owner check AND a verified official
  connection record (`status: connected`, `official: true`, `verifiedAt`).
- DONE only when CI, Supabase cloud, live login, live AI, two-device sync,
  worker deployment, integrations, APK device test and owner merge yes are all true.
- Truthy non-boolean values (e.g. `"yes"`) do not pass gates.
- Assistant identity: Satoro, girl voice `avocado_v2:isabella`, "This is Satoro Gojo".
  Wake word / real phone call not claimed.

Owner/live blockers unchanged: Supabase env on Render (`cloudConfigured=false`),
approval SQL + signing secret + redeploy yes, live login/AI/two-device sync,
worker deployment, official Meta/WhatsApp/payment accounts + backend secrets,
Expo/EAS token + APK build + TECNO test, merge only after owner basic yes + CI green.
No merge, deploy, spend or secrets in this batch.
