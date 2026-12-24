# SATORO GOJO — Autonomous Business OS 17 Requirements (2026-12-24)

Status: **NOT DONE**. Built on Core-23 batch (`src/core23.mjs`) +
`src/autonomous17.mjs`. Owner-achieved base preserved, not rebuilt:
web login + AI sync, projects/tasks/CRM/finance, briefing/multi-business,
background worker, payment code, voice configuration.
Meta/WhatsApp skipped by owner. Brave pending owner decision. No spend.

## Behaviour contract
GOJO prepares autonomously (discovery hypotheses, evaluation, business
model/name/pricing/website draft/marketing draft/workforce tasks) and asks
the owner only for sensitive/irreversible actions: spending, purchases,
legal/registration, account changes, payments/refunds, publishing/sending,
deletion. Preparation spends KES 0, sends nothing, publishes nothing.
Queued launch tasks are **not** a launched business; launch requires live
website/channel/payment evidence. Research is hypothesis-only until Brave
(or another approved live source) provides sourced evidence.

## Status
| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| 1 | Independent Discovery | Partial | `discoveryCycle`, no owner forms, zero-capital first; live internet Brave-blocked |
| 2 | Opportunity Evaluation | Partial | `selectStrongest` ranking + reason; estimates, hypothesis evidence |
| 3 | Business Preparation | Partial | `prepareBusiness` full draft pack pre-approval |
| 4 | Creation and Launch | Partial | `launchBusiness` owner-gated tasks; publish/hosting/domain gated |
| 5 | AI Workforce | Partial | `workforceCycle` assign/monitor/reassign; worker live internal jobs |
| 6 | Operations | Partial | `operationsCycle`; interrupt only approvals/money/failures |
| 7 | Marketing and Sales | Partial | Campaign/follow-up drafts; channels skipped/gated |
| 8 | Customer/Order Mgmt | Partial | CRM/orders/support triage drafts |
| 9 | Financial Management | Partial | Recorded finance + payment evidence gate; test payment pending |
| 10 | Growth/Reinvestment | Partial | From recorded net only; spend owner-gated |
| 11 | Internet Intelligence | Blocked | Brave decision pending |
| 12 | Background Autonomy | Partial | 15-min worker green; resume/idempotency rules |
| 13 | Command Centre | Partial | `commandCentre` real-record briefing; APK test pending |
| 14 | Approval System | Partial | `approvalPolicy` routine vs sensitive; receipts/signing |
| 15 | Multiple Businesses | Partial | Scoping/switcher/combined report |
| 16 | Security/Reliability | Partial | `reliabilityCheck` duplicate block; redirect/backup drill pending |
| 17 | Final Behaviour | Partial | Morning briefing generator; end-to-end real test pending |

## Tests
`src/core23.test.mjs` (17) + `src/autonomous17.test.mjs` (10), run locally
before push; CI typecheck on PR. Counts updated in PR/issue evidence.

## Hard later (owner yes / money / external)
Brave live research; Meta/WhatsApp if reopened; domain/hosting/email;
payment details + verified test payment; Supabase Auth redirect fix;
backup/restore drill; APK build + TECNO KI5q test; deploy merged batches.
Until discovery-to-growth passes end to end with real evidence: NOT DONE.
