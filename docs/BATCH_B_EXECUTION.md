# Batch B — execution wiring: internal draft jobs (2026-12-27)

Status remains **NOT DONE**. Owner direction: continue checklist
improvements that are free/no-card; save everything to SATORO GOJO;
DONE only when verified.

## What was wired

The free GitHub Actions worker previously ran only `heartbeat`, `noop`
and `discovery`. It now also runs internal draft jobs built from the
existing domain modules (`backend/job-drafts.mjs`):

- `briefing_draft` — real-data briefing from the supplied workspace
  records (`src/briefing.mjs`), scoped by business.
- `followup_draft` — due CRM follow-ups (`src/sales-crm.mjs`
  `followUpReminders`) turned into exact draft texts signed as Satoro,
  capped at 10 drafts. `approvalRequired: true`, `sent: false`.
- `content_draft` — a marketing content item in `Draft` status
  (`src/marketing.mjs`) plus its publish-gate reasons.
  `approvalRequired: true`, `published: false`.
- `research_draft` — one labelled research query through Brave-first /
  free GDELT-Wikimedia fallback. Weak or hypothesis-only evidence is
  labelled, never presented as proof of demand.

Drafts only. Nothing sends, publishes, spends or contacts anyone.
Meta/WhatsApp remain skipped by the owner. Brave remains later, after
first client money (card required even for free credit).

## API

Authenticated (backend access token + signed-in user token, same pattern
as `/api/runs`):

- `POST /api/jobs` — queue one internal job. Types allowed:
  `briefing_draft`, `followup_draft`, `content_draft`, `research_draft`,
  `discovery`, `heartbeat`. External kinds and unknown types are
  rejected with 400 and never queued. Payload is size-bounded;
  optional `businessId`, `idempotencyKey`, `runAt`.
- `GET /api/jobs` — the signed-in owner's latest 20 jobs with status,
  result and last error. Owner-scoped by `user_id` in every query.

`/health` and `/api/status` now list `workerDraftJobTypes` (names only).

## Evidence

- Local tests: `backend/job-drafts.test.mjs` + `backend/worker.test.mjs`
  12/12, `backend/server.test.mjs` 33/33 (2026-12-27).
- Live execution still needs the owner Render deploy of this merge;
  the worker itself already runs free on GitHub Actions.

## Still NOT DONE / owner blockers

1. Render deploy (web + backend) of latest main, then live
   `/health` + queue one `briefing_draft` job and confirm the worker
   result appears in `GET /api/jobs`.
2. Payment details in Render + one verified test payment
   (Google Pay first, then M-Pesa, then PayPal).
3. APK build + TECNO KI5q test.
4. Supabase Site URL redirect fix.
5. Meta/WhatsApp skipped by owner.
6. Brave card/key later, after first client money.
