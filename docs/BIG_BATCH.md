# Big batch (owner: fewer approvals)

Prepared locally first, then ONE push to PR #25 + ONE issue #24 comment + CI check.

## Added `src/big-batch.mjs`
- Release gate: DONE only when CI, Supabase cloud, live login/AI, two-device sync, worker, integrations, APK device test and owner merge yes are all verified; otherwise NOT_DONE with exact missing list.
- Owner action list: Supabase Render env, approval signing secret (Render only), live login/AI test, APK TECNO test, official integrations.
- Cost guard: zero-capital allowed; any spend needs owner approval and budget.
- Fraud check: payment-before-proof, guaranteed income, no terms, pressure, unverified identity.
- Notification plan: alarm + girl voice `avocado_v2:isabella`, phrase "This is Satoro Gojo"; real phone call explicitly not claimed.
- Offline sync planner: dedupe + priority order.
- Export manifest: counts only, no secrets, owner-controlled.
- Daily briefing: verified revenue only (null otherwise), no fake external-action/integration claims.

## Still NOT DONE / owner blockers
Supabase env on Render (`cloudConfigured=false`), approval-receipt SQL + signing secret + redeploy, live login/AI/two-device sync, persistent worker deployment, official Meta/WhatsApp/payment accounts + backend secrets, Expo/EAS APK + TECNO test, merge only after owner basic yes + CI green.
No merge, deploy, spend or secrets in this batch.
