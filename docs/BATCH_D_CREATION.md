# Batch D — creation: launch draft artifact + growth plan (2026-12-27)

Status: **NOT DONE**. Money spent: 0. Drafts only.

Closes the vision-audit plan's creation batch and area 13
(growth/reinvestment) at the code level:

- New internal job `launch_draft` (`backend/launch-draft.mjs`).
  - Owner-approved opportunity only (`ownerApproved: true` or status
    `Approved`); unapproved returns `awaiting_owner_approval` and
    creates no artifact.
  - Builds a real business draft via `src/business-builder.mjs`:
    selected name, branding record (tone/logo brief/palette, hex-only),
    catalogue records (bounded, owner prices only — never invented),
    readiness blockers, approval gate still `not_requested`.
  - Renders a self-contained DEMO landing-page HTML artifact: no
    scripts, no external assets, all text escaped, clearly labelled
    "DEMO — not a live business yet", no fake claims/reviews/stock,
    no payment taken. Hosting/domain/checkout stay `not_connected`.
  - Growth/reinvestment plan from recorded finance entries only
    (`src/finance.mjs`): no recorded profit => zero-capital actions
    only; recorded profit => suggested reserve/reinvest/owner/
    experiment split. Spends nothing; owner approves any spend.
- CEO loop now queues `launch_draft` per approved opportunity
  (idempotency key `ceo-<slug>-launch`) alongside research/content/
  briefing drafts.
- `POST /api/jobs` accepts `launch_draft`; external kinds still
  rejected. `/health` + `/api/status` list `workerLaunchJobTypes`.

Queue example (authenticated):

```json
POST /api/jobs
{
  "type": "launch_draft",
  "idempotencyKey": "launch-glow-bookings",
  "payload": {
    "ownerApproved": true,
    "businessName": "Glow Bookings",
    "opportunity": { "id": "glow", "title": "Salon bookings",
      "audience": "salons", "problem": "missed bookings",
      "idea": "Booking page for salons" },
    "catalogue": [{ "name": "Starter booking page",
      "priceMinor": 1250000, "currency": "KES" }],
    "financeEntries": []
  }
}
```

Result is stored on the job (`GET /api/jobs`): draft record, readiness
blockers, demo HTML, growth plan. Publishing/hosting/domain/checkout
remain owner-approval + live-evidence steps; nothing here publishes.

Owner blockers unchanged: Render deploy of latest main + live job
verification, payment details + verified test payment, APK + TECNO
KI5q test, Supabase Site URL redirect fix, Meta/WhatsApp skipped,
Brave card/key later after first client money.
