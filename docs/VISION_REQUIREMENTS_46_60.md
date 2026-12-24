# SATORO GOJO — Vision requirements 46–60 (2026-12-24)

Extension of the vision audit (`docs/VISION_GAP_AUDIT_2026-12-24.md`,
requirements 14–33 in `docs/VISION_REQUIREMENTS_14_33.md`; 34–45 tracked
separately). Status overall: **NOT DONE**. Meta/WhatsApp skipped by owner,
Brave pending, no spend without owner approval, no fake numbers/reviews.

46. **Subscriptions / recurring revenue** — Plans, trials, renewals, failed
    payment retries, pause/cancel, churn and MRR reporting per business.
    Today: PARTIAL (invoice/payment logic, finance summaries). Missing:
    subscription records/lifecycle, renewal reminders, processor billing
    (Google Pay TEST only, item 10). Evidence: test subscription renews,
    failed payment flagged, MRR matches recorded payments.

47. **Tax** — Kenya tax obligations per business type (income tax, VAT
    thresholds, withholding, turnover tax where applicable), records ready
    for filing, deadline reminders. Today: PARTIAL (cashbook categories,
    compliance reminder model). Missing: tax rules review by a qualified
    person, filing-ready reports. Evidence: accountant-reviewed report
    format; GOJO never files or gives tax advice as authority.

48. **Reputation / reviews** — Collect real reviews with consent, respond
    to complaints, track ratings per business, never fake reviews.
    Today: PARTIAL (feedback/satisfaction logic in CRM module). Missing:
    review collection channel, public profile monitoring. Evidence: real
    customer review recorded with consent, complaint handed to owner.

49. **Social presence** — Profiles, content calendar, posting with approval,
    engagement tracking per business. Today: PARTIAL (marketing drafts +
    calendar wired in Batch A; Orvanta posting runs through Muse).
    Missing: in-app publishing (Meta skipped), analytics import.
    Evidence: approved post published with post ID, results recorded.

50. **Affiliate / partnerships** — Partner offers, referral links/codes,
    commission tracking, payout approval, disclosure. Today: MISSING
    (no affiliate records). Missing: partner registry, attribution,
    commission reconciliation. Evidence: referred sale tracked end to end,
    commission calculated from recorded payment, owner approves payout.

51. **Sales automation** — Approved-pattern follow-ups, quote/deposit
    messages, reminders, pipeline stage moves, daily limits respected, no
    spam/bots. Today: PARTIAL (pipeline, follow-up reminders, deposit
    message logic; sending channels not connected). Missing: executor
    dispatch (Batch B), channel connections. Evidence: due follow-up draft
    created, owner approves, send recorded with receipt.

52. **Customer portal** — Customer sees own orders, invoices, bookings,
    demos and support history; owner-only data never leaks across customers.
    Today: PARTIAL (customer portal view logic in CRM module). Missing:
    customer login, live portal screen, access-control test. Evidence:
    two test customers each see only their own records.

53. **Knowledge base** — Business SOPs, price lists, FAQs, scripts and
    lessons searchable by agents and owner; versioned edits.
    Today: PARTIAL (notes, shared workspace records). Missing: structured
    knowledge collections, search, agent citation of sources. Evidence:
    agent answer cites the exact SOP/price record used.

54. **Evaluation / quality** — Test sets for AI replies, plans and research;
    score accuracy, tone, safety; regressions block release.
    Today: PARTIAL (~290 unit tests, CI typecheck, evidence gates).
    Missing: AI output eval set, scoring dashboard. Evidence: eval run
    report with pass/fail per scenario before a release is called ready.

55. **Recovery** — Account recovery, lost phone, server/DB failure,
    corrupted sync: restore service and data with owner identity checks.
    Today: PARTIAL (conflict archive, local-first, backup models).
    Missing: recovery drill, documented runbook. Evidence: timed drill on
    clean install restoring workspace and login.

56. **Export / portability** — One-tap export of all business data
    (customers, finance, orders, content, documents) in open formats.
    Today: PARTIAL (import/export model). Missing: export UI/API, format
    verification. Evidence: export file opened outside GOJO with record
    counts matching the app.

57. **Simulation / what-if** — Price, budget and launch scenarios from
    recorded data only, clearly labelled estimates, kill rules before spend.
    Today: PARTIAL (cashflow forecast from recorded months, growth split
    recommendation in Batch A). Missing: scenario builder UI, sensitivity
    ranges. Evidence: scenario shows assumptions + recorded base, never
    presented as guaranteed profit.

58. **Fraud monitoring** — Detect fake payment proofs, supplier scams,
    duplicate/refund abuse, suspicious account activity; freeze and escalate
    to owner. Today: PARTIAL (fraud-check lists, payment proof verification
    logic). Missing: continuous monitoring rules/alerts. Evidence: seeded
    fake proof flagged, no work released before owner verification.

59. **Monitoring / observability (advanced)** — Beyond requirement 26:
    per-business KPI alerts, worker/API error rates, AI cost per business,
    anomaly detection on recorded numbers. Today: PARTIAL (health, worker
    heartbeat, analytics signals, cost model). Missing: dashboards/alert
    routing. Evidence: forced anomaly produces one sleep-safe alert with
    cause and recovery.

60. **Templates** — Reusable, owner-approved templates: websites, stores,
    offers, DMs, invoices, contracts, content hooks; versioned, per-business
    variables, no copied third-party branding. Today: PARTIAL (message
    scripts, builder drafts, content drafts). Missing: template library UI,
    versioning, approval state. Evidence: template applied to a new
    business, variables filled, owner approves before any send/publish.

## Batch mapping

- Batch A (PR #32): 49/51/57 partially (drafts, pipeline, forecast/growth).
- Batch B execution: 46 reminders, 51 dispatch, 58/59 alerts.
- Batch C creation: 49 publishing path, 52 portal, 60 templates.
- Batch D money: 46 billing, 47 tax reports, 50 commissions.
- Batch E research: 48/49 evidence sources if Brave approved.
- Batch F release: 54 evals, 55 recovery drill, 56 export verification.
- Owner-gated: 47 accountant review, 49 Meta if reopened, 50 partner deals.

DONE only when requirements 1–60 each have live evidence or explicit owner
exclusion. Until then: **NOT DONE**.
