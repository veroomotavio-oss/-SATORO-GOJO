# Batch A — wiring modules to screens/API + business scoping (2026-12-24)

Status: **NOT DONE**. This batch closes the audit's Batch A gap only.
Meta/WhatsApp remain skipped by owner. Brave remains pending owner decision.
No spend, no external sends/publishing.

## What changed

1. `src/business-scope.mjs` — multi-business scoping. Legacy untagged
   records belong to `default`; `all` is the combined view. Businesses come
   from `moduleRecords.businesses` plus businessIds seen on real records.
2. `src/briefing.mjs` — one real-data briefing aggregating the existing
   domain modules: finance (summary/P&L/forecast/invoices), CRM (pipeline/
   conversion/follow-ups), marketing (campaigns/content calendar), workforce
   (queue stats), supply (low stock/value), analytics metrics, attention
   queue, and a growth/reinvestment recommendation (recommendation only).
3. `app/business.tsx` — Businesses screen: switcher (All + each business,
   add business), daily briefing, attention queue, and tagged record
   creation for finance entries, CRM leads, content drafts, workforce jobs
   (agent picker) and inventory items. Records created here carry
   `businessId` and sync through the existing workspace/moduleRecords cloud
   sync.
4. Home (`app/index.tsx`) — daily briefing metrics for the active business
   scope + Businesses module link.
5. Operations (`app/operations.tsx`) + workspace store — new customers,
   cashbook entries, approvals and projects are tagged with the active
   business id; `activeBusinessId` lives in the workspace store and is
   persisted on device from the Businesses screen.
6. Navigation — `/business` added to swipe/search sections after Business
   (Operations).
7. Backend API — `POST /api/briefing` (backend access token required, same
   auth/rate-limit gate as other routes). Body `{workspace, businessId}`;
   returns the same `buildBriefing` result the screens use. No AI provider
   needed for this route.

## Tests

- `src/business-scope.test.mjs` — scoping, legacy default, business list,
  reserved `all`, task-follows-project.
- `src/briefing.test.mjs` — scoped briefing wires finance/CRM/marketing/
  workforce/supply, combined vs default, empty workspace invents nothing.
- `backend/server.test.mjs` — `/api/briefing` 401 without token, scoped
  200 with token.
- Existing suite runs via `npm test` (`src/*.test.mjs` glob picks up the new
  tests); CI typecheck must pass before merge.

## Honest limits

- Briefing numbers are manual recorded data, not verified revenue/profit.
- Marketing publishing, CRM sending and workforce external actions remain
  gated: owner approval + official connected channel required. Meta skipped.
- Discovery research remains hypothesis-only until Brave decision (item 15).
- Payment live test still needs owner Render details + one verified test
  payment (item 10). Google Pay stays TEST.
- APK build (item 12) and TECNO KI5q device test (item 13) still pending;
  this screen has not been device-tested yet.
- Next batches per audit: B execution/worker job types + CEO loop,
  C website/store generation, D money loop, E Brave, F release/APK.
