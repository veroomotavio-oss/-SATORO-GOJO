# Owner batch (checklist continuation)

Status: **NOT DONE** until every release gate is verified true. Refs #24, PR #25.

Added `src/owner-batch.mjs` (+types/tests), wired briefing into `app/modules.tsx`:

- Sleep-safe alerts: no alarm/voice while owner sleeping or quiet hours; urgent
  items queue silently for when awake (owner rule 2026-12-24). Also fixed
  `notificationPlan` (big-batch) and `reminderPlan` (max-batch) the same way.
- Approval queue: deduped, money/deal first, expired flagged, basic yes/no
  only, never auto-approved.
- Tamper-evident audit chain: hash-linked append + verify (operations/audit).
- Export/import guard: versioned, real counts, secret-looking keys rejected,
  import needs owner confirm and never overwrites silently.
- Lead scoring from recorded signals only; opt-out/lost closes contact.
- Deal desk draft: price + 50% deposit message as Satoro from Orvanta,
  sends nothing, no result guarantees.
- Task lifecycle guard: legal transitions only; external-action completion
  requires an approval receipt.
- Morning briefing from real records only; revenue null unless verified.

No merge, deploy, spend, secrets, paid APIs, or external sends in this batch.
Owner/live blockers unchanged: Supabase env on Render (`cloudConfigured=false`),
approval SQL + signing secret + redeploy yes, live login/AI/two-device sync,
worker deployment, official Meta/WhatsApp/payment accounts + backend secrets,
Expo/EAS token + APK build + TECNO SPARK 10 test, AI provider/model alignment,
Brave key/pricing decision, merge only after owner basic yes + CI green.
