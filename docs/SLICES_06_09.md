# SATORO GOJO — Slices 6–9 (Sales/CRM, Finance, Marketing, Supply Chain)

Pure-logic modules only. No UI, no network, no sending, no payment, no
publishing, no ordering. Nothing in these slices claims an integration works;
connected/official status is only reported when the owner supplies a verified
official account record. Built from the owner checklist (sales/customer
management, CRM/retention, finance/accounting, marketing/social, supply
chain/inventory) plus approved additions only: M-Pesa/manual payment proof,
deposit reconciliation, refunds/disputes, calendar/reminders, email support
triage, customer portal spec, fraud checks, human handoff. No invented
features, no paid APIs, no secrets.

## Files (mirror repo paths)

| File | Slice | Contents |
|---|---|---|
| `src/sales-crm.mjs` (+ `.d.mts`, `.test.mjs`) | 6 | Lead capture, pipeline stages (general + Orvanta outreach stages/templates/daily limits adapted from prepared `orvanta-crm`: Satoro intro, no demo link in first DM, 20 new DMs/day, 10 follows/day), enquiries, quotations, orders, sale payments linked to finance entries, conversion rates, customer history, follow-up reminders + calendar reminders, approved-automation queue (blocked without Approved approval or over daily limit), segmentation, support enquiries + email triage with human handoff, feedback/satisfaction, retention/repeat analytics, WhatsApp/email integration status (not connected unless official+verified), customer portal view model (spec only) |
| `src/finance.mjs` (+ `.d.mts`, `.test.mjs`) | 7 | Income/expense entries, cashflow by month, P&L, budgets vs actual, forecast (average of recorded months only, `null` with no history), invoice lifecycle, payment records with M-Pesa/manual proof, proof verification checklist, deposit reconciliation (duplicate-reference guard), refunds (approval-gated before Sent) and disputes, bookkeeping reconciliation vs owner-supplied statement lines, per-business + combined reports, available/reinvestment funds. KES default. Figures only from recorded entries — never invented; tax rate is owner-supplied, never assumed |
| `src/marketing.mjs` (+ `.d.mts`, `.test.mjs`) | 8 | Strategy/campaigns (paid campaign cannot go Active without Approved approval), content calendar, post/image/video/ad/story/carousel draft records, channel connection status (official only), schedule/publish approval gate (Approved approval + connected official channel + caption/media), performance records (reach/leads/conversions), cost vs results (cost per lead/conversion, ROAS only when revenue recorded, else `null`) |
| `src/supply-chain.mjs` (+ `.d.mts`, `.test.mjs`) | 9 | Supplier records + quote comparison (source/price/MOQ/shipping, MOQ flagged, landed-cost ranking), samples (pay gate), purchase orders (approval + fraud-check gate before Placed), communication log, inventory/stock movements/low-stock/value (unvalued where no cost recorded), landed cost + margin, fulfillment/shipping tracking records, fraud-check checklist (`pass`/`review`/`block`) |

## Integration / wiring notes (not done here — shared files untouched)

- Existing store (`src/workspace.tsx`) already has `customers`,
  `financeEntries`, `approvals`. These modules are shape-compatible:
  `leadToCustomer()` returns the existing `Customer` shape;
  `createFinanceEntry()` / `recordSalePayment().financeEntry` /
  `refundFinanceEntry()` return the existing `FinanceEntry` shape extended
  with `businessId`, `currency`, `sourceType/sourceId`, `reference`.
  Approval gates consume the existing `ApprovalRequest` shape
  (`{status: 'Approved'}`).
- Wiring still needed by whoever owns shared files: add state slices for
  leads/enquiries/quotations/orders/payments/invoices/campaigns/content/
  suppliers/quotes/POs/inventory/shipments/support/feedback to the workspace
  store + persistence + cloud merge, add screens (e.g. extend
  `app/operations.tsx` or new routes), and add the four test files to the
  `test` script in `package.json`. None of that was edited in this slice set.
- UI direction (owner decision 2026-12-24, checklist dashboard/UX): clean
  white/black ChatGPT-like minimal interface — white background, black text,
  neutral gray borders, minimal. No purple/gold theme. Apply to any screens
  built on these modules.
- Records are plain JSON; ids are caller-suppliable for sync/import.

## Incomplete — needs owner accounts/approval, labelled incomplete

- **Payment gateway / M-Pesa API:** not integrated. Only manual proof
  recording + owner-confirmed verification against the real statement.
  Daraja/gateway access needs owner business account + approval (and may cost).
- **Official WhatsApp / email / social APIs:** not connected. Modules report
  `not_connected` until an official, owner-verified account record exists.
  No message is sent and nothing is published by these modules; scheduling/
  publishing/sending executors do not exist yet.
- **Shipping/carrier APIs:** not integrated. Shipment status is manually
  recorded from owner/courier updates.
- **Customer portal:** view model/spec only — no auth, hosting, or public link.
- **Automation execution:** queue + gates only; no worker sends follow-ups.
- **Tax/legal:** no tax rules assumed; owner supplies rates. Kenya compliance
  reminders belong to the legal slice, not here.

## Tests

`node --test src/sales-crm.test.mjs src/finance.test.mjs src/marketing.test.mjs src/supply-chain.test.mjs`
— 24 tests, all passing at authoring time (Node 24). Covers templates/limits,
pipeline/quotation/order/payment→finance link, conversion/retention,
automation blocking, triage escalation, P&L/cashflow/budget/forecast honesty,
invoice lifecycle, M-Pesa proof + duplicate-reference reconciliation, refund
approval gate, bookkeeping reconciliation, publish gate, performance/cost
maths, supplier comparison/MOQ, landed cost/margin, fraud decisions, PO gate,
stock rules, shipment lifecycle.
