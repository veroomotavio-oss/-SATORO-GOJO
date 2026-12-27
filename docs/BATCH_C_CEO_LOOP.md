# Batch C — CEO loop + daily briefing schedule (2026-12-27)

Status remains **NOT DONE**. Owner direction: continue checklist
improvements that are free/no-card; save everything to SATORO GOJO;
DONE only when verified. Money spent: 0.

## What was wired

Closes the Batch B remainder (CEO-loop job creation from approved
opportunities + daily briefing schedule logic) in `backend/ceo-loop.mjs`:

- `ceo_cycle` job — evaluates recorded opportunities
  (`src/autonomous17.mjs`). Owner-approved ones (max 3 per cycle) get
  launch tasks plus queued internal draft jobs: `research_draft`,
  `content_draft`, `briefing_draft`. Child jobs are idempotency-keyed
  (`ceo-<slug>-research/content`, dated briefing key), so re-running a
  cycle never duplicates launch prep. Unapproved opportunities are
  prepared only and reported as awaiting the owner's basic yes —
  no child jobs are created for them.
- `daily_briefing` job — builds the real-data briefing
  (`src/briefing.mjs`), stores it as the job result (no message, no
  alarm), and queues tomorrow's briefing at the configured local hour
  (default 06:00 Asia/Qatar) with a date idempotency key, so the chain
  can never double-book. `nextDailyRunAt` is pure, timezone-aware
  schedule logic with a safe fallback timezone.
- Worker (`backend/worker.mjs`) — new `enqueueJobs` store method
  (PostgREST insert, `resolution=ignore-duplicates` on
  `user_id,idempotency_key`) and child-job handling in
  `runWorkerOnce`: enqueue first, then complete with
  `enqueuedCount`/`enqueuedKeys` in the result. A failed enqueue fails
  the parent job for retry; idempotency keys make the retry safe.
- API — `POST /api/jobs` now also accepts `ceo_cycle` and
  `daily_briefing`; external kinds are still rejected with 400.
  `/health` + `/api/status` list them in `workerDraftJobTypes` and
  `workerCeoJobTypes` (names only).
- Correction: website demo draft branding updated Orvanta →
  SATORO GOJO (`src/core23.mjs`); Orvanta closed 2026-12-26.

Drafts and internal jobs only. Nothing sends, publishes, spends,
contacts anyone or alarms the owner. Launch is never claimed until
website/channel/payment evidence is verified live. Meta/WhatsApp
remain skipped by the owner; Brave remains later, after first client
money (free fallback research is labelled by `research_draft`).

## How the owner starts it (after deploy)

Queue one `daily_briefing` job via `POST /api/jobs`
(`payload: { timezone: 'Asia/Qatar', briefingHour: 6, workspace }`) and
it reschedules itself daily. Queue `ceo_cycle` with
`payload.opportunities` (set `ownerApproved: true` only on the ones
the owner said yes to) to create launch draft jobs.

## Evidence

- Tests: `backend/ceo-loop.test.mjs` (approved → child jobs,
  unapproved → none, launch cap, slug keys, timezone schedule,
  briefing chain) + worker enqueue test + server health test.
  CI (`validate.yml`) runs `npm test` + typecheck on the PR.
- Live execution still needs the owner Render deploy of this merge;
  the worker itself already runs free on GitHub Actions.

## Still NOT DONE / owner blockers

1. Render deploy (web + backend) of latest main, then live
   `/health` (expect `workerCeoJobTypes`) + queue one
   `daily_briefing` and one `ceo_cycle` job and confirm child jobs
   appear in `GET /api/jobs`.
2. Payment details in Render + one verified test payment
   (Google Pay first, then M-Pesa, then PayPal).
3. APK build + TECNO KI5q test.
4. Supabase Site URL redirect fix.
5. Meta/WhatsApp skipped by owner.
6. Brave card/key later, after first client money.
