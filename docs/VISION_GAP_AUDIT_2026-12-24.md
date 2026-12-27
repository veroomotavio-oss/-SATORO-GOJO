# SATORO GOJO — Vision Gap Audit (2026-12-24)

Owner vision: fully autonomous Business OS that can discover, create, launch,
operate, manage and grow businesses with minimal owner involvement. Status:
**NOT DONE**. This audit compares that vision to `main` at `5740b45`
(merge PR #30). Live backend `/health` on 2026-12-24 reports the same commit,
Gemini `gemini-3.5-flash-lite`, auth/cloud/approval-signing configured.

## Headline finding

The logic layer is broad (~290 test cases across `src/*.test.mjs`,
`backend/*.test.mjs`, `scripts/*.test.mjs`), but most domain modules are
**not wired into the app UI or backend routes**. App screens import mainly
`src/workspace`, `src/ui`, `src/gojo-api`; modules such as
`discovery-evidence`, `business-builder`, `sales-crm`, `finance`,
`marketing`, `workforce`, `supply-chain`, `operations` are tested pure logic
with little/no screen or API surface. Backend routes are only: `/health`,
`/api/status`, `/api/ai/test`, `/api/account/*`, `/api/workspace`,
`/api/runs`, `/api/chat`, `/api/plan`, `/api/execute`, `/api/discover`.
So GOJO today = working shell + AI chat/plan/discover drafts + cloud-synced
projects/tasks/leads/cashbook records + background heartbeat worker. It is
not yet an autonomous operator. No rebuild needed; the gap is wiring,
execution, and evidence.

## Area by area

1. **Autonomous Business Discovery — PARTIAL.** `/api/discover` returns 3
   Gemini hypothesis opportunities; `discovery-evidence.mjs` +
   `research-provider.mjs` score evidence and gate Brave. Missing: Brave key
   (item 15, pending owner decision), real market/competitor data, scheduled
   discovery runs, evidence attached to opportunities in UI. Outputs must
   stay hypothesis-only until Brave/live sources verified.
2. **Business Creation — PARTIAL.** `business-builder.mjs` drafts
   business/website/store/funnel plans; approving an opportunity creates a
   project + 3 starter tasks. Missing: actual website/store generation and
   publishing from inside GOJO, branding assets, product/service catalog
   creation, hosting/domain/checkout (all `not_connected` in code).
3. **Autonomous Management (CEO agent) — PARTIAL.** `/api/plan` CEO prompt
   coordinates 5 specialist roles; `/api/execute` produces internal drafts.
   Missing: persistent CEO loop, agent memory beyond workspace records,
   delegation to worker jobs, progress reporting, escalation policy in code.
4. **CRM and Sales — PARTIAL.** Customers/leads with stages in workspace;
   `sales-crm.mjs` pipeline/follow-up logic tested. Missing: lead generation
   source, bookings/orders UI wired to module, follow-up sending (channels
   `not_connected`), conversion tracking from real events.
5. **Finance — PARTIAL.** Manual cashbook in UI; `finance.mjs` P&L, budgets,
   forecast, invoices, refunds, reconciliation tested; `backend/payments.mjs`
   Google Pay TEST + PayPal.Me + M-Pesa/bank/cash manual proof. Missing:
   owner payment details in Render, one verified test payment, live processor
   (Google Pay needs Stripe/PayPal Business), finance module wired to screens.
6. **Marketing Studio — PARTIAL/MISSING.** `marketing.mjs` campaigns/content
   calendar/publish gate tested. Missing: video/clip/ad generation, media
   pipeline, publishing (Meta skipped by owner), campaign analytics.
7. **Workforce — PARTIAL.** `workforce.mjs` + `worker-runtime.mjs` roles,
   task lifecycle, approval gates; GitHub Actions worker runs every 15 min
   and heartbeat verified live (green tick 2026-12-24). Missing: worker only
   executes `heartbeat` internal jobs; no job types for research/sales/
   marketing/finance work; external jobs stay queued; no agent collaboration
   or progress reports in UI.
8. **Intelligence — PARTIAL.** `analytics.mjs` real-record briefing/scoring;
   Intelligence screen exists. Missing: real-time research (Brave pending),
   competitor monitoring, forecasting from real data volume, recommendations
   loop into approvals.
9. **Home Dashboard — PARTIAL.** Home shows real stored projects/tasks/
   leads/money/approvals; swipe nav + bottom nav accepted by owner on web.
   Missing: daily briefing generation/schedule, agent status, problems/
   attention queue, revenue/expense summary wired to finance module.
10. **Autonomous Execution — MISSING (by design gates).** Approval receipts,
    signing, audit chain, rate limits exist; but approvals do not execute
    actions, and no routine-task autonomy policy/runner exists. Interrupt-only
    behaviour needs: approved-pattern registry, executor dispatch, receipts
    with evidence, sleep-safe alerts.
11. **Integrations — PARTIAL.** Gemini live and tested; cloud login/sync
    verified two-session; voice config girl `avocado_v2:isabella` set, playback/
    wake/call untested; Meta code merged but owner setup skipped; WhatsApp
    skipped; Brave pending. Supabase Auth redirect still `localhost:3000`,
    must become `https://satoro-gojo-web.onrender.com`.
12. **Multi-business — PARTIAL.** Finance reports accept `businessId`;
    multi-business switcher/roles are models only. Workspace records have no
    business scoping in UI; no per-business dashboard/agents yet.
13. **Growth and Reinvestment — MISSING.** No profit-based expansion
    recommendations, reinvestment planning, or portfolio strategy in UI/API;
    only finance primitives to build on.

## Broken / stale

- `docs/PROJECT_STATUS.md` blockers are stale: login, AI test, sync, worker,
  Expo token are now done; update it in the next batch.
- Worker grant fix was applied manually in Supabase; full migration policies
  should be re-checked against live DB before relying on RLS.
- Shortened worker SQL run by owner omitted some migration constraints/
  policies; verify live schema vs `20261224174000_add_worker_jobs.sql`.
- No APK built yet; TECNO KI5q device test pending (item 12/13).

## Plan — maximum batches, no rebuild

- **Batch A (wiring):** connect existing modules to screens/API — finance,
  CRM pipeline/bookings, marketing calendar, workforce tasks, analytics
  briefing on Home; businessId scoping + switcher. Tests per module already
  exist; add UI/API integration tests.
- **Batch B (execution):** worker job types (research draft, follow-up draft,
  briefing, content draft) with approval gates + evidence receipts; CEO loop
  creating jobs from approved opportunities; daily briefing schedule.
  Update 2026-12-27: draft job types + authenticated `/api/jobs` queue/list
  wired (`docs/BATCH_B_EXECUTION.md`); CEO loop job creation from approved
  opportunities and daily briefing schedule remain open. Status **NOT DONE**.
- **Batch C (creation):** website/store/demo generation from approved business
  draft to a publishable artifact, owner approval before publish; branding/
  catalog records.
  Update 2026-12-27 (Batch D): `launch_draft` job builds the business
  draft + branding/catalogue + self-contained DEMO HTML artifact +
  recorded-profit growth plan; CEO loop queues it per approved
  opportunity. Publish/host/domain/checkout still approval-gated and
  not_connected. See `docs/BATCH_D_CREATION.md`. Status **NOT DONE**.
- **Batch D (money):** owner Render payment details + verified test payment;
  invoice→payment→cashbook loop in UI.
- **Batch E (research):** Brave decision (item 15); if yes, live discovery
  with cited evidence; if no, keep hypothesis-only labelling.
- **Batch F (release):** Supabase redirect fix, APK build via existing EAS
  workflow, TECNO KI5q test (install, login, swipe, project/task, AI, voice,
  sync), security/backup restore drill.
- Meta/WhatsApp remain skipped until owner reopens them.

DONE only when: each area has live evidence, APK tested on device, security
gates pass. Until then NOT DONE.

## Requirements 14–33 (added 2026-12-24)

Owner added twenty further requirements: 14 security, 15 backup,
16 notifications, 17 customer acquisition, 18 suppliers, 19 orders,
20 legal/compliance, 21 domains/hosting, 22 email, 23 documents/files,
24 workflow automation, 25 shared memory, 26 monitoring, 27 approvals,
28 customer support, 29 international, 30 continuity/offline,
31 verification, 32 ownership/portability, 33 self-improvement.
Full requirement, current state and acceptance evidence for each:
`docs/VISION_REQUIREMENTS_14_33.md`. All twenty are PARTIAL or MISSING
today; none may be marked done without live evidence. Status remains
**NOT DONE**.

## Requirements 46–60 (added 2026-12-24)

46 subscriptions, 47 tax, 48 reputation, 49 social, 50 affiliate,
51 sales automation, 52 customer portal, 53 knowledge base,
54 evaluation, 55 recovery, 56 export, 57 simulation,
58 fraud monitoring, 59 advanced monitoring, 60 templates.
Full text/state/evidence: `docs/VISION_REQUIREMENTS_46_60.md`.
Requirements 34–45 were deleted by the owner on 2026-12-24 and are not tracked. Status remains **NOT DONE**.

## Priority order

Fast/easy first, hard later: see `docs/PRIORITY_FAST_FIRST.md`.
