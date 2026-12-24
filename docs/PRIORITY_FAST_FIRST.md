# SATORO GOJO — priority order: fast/easy first, hard later (2026-12-24)

Owner rule: do fast, easy, zero-capital tasks first; hard, paid, approval-
heavy or external-account tasks later. Status remains **NOT DONE**.
Meta/WhatsApp skipped, Brave pending, no spend without owner approval,
no alarms while owner is sleeping.

## Tier 1 — fast/easy, do first (hours, KES 0, no new accounts)

1. Merge + deploy Batch A (PR #32) after CI; verify `/api/briefing` and the
   Businesses screen on web. (Requirements 17–19, 24–25, 27, 33 partial)
2. Supabase Auth redirect fix: `localhost:3000` →
   `https://satoro-gojo-web.onrender.com`; test confirmation email landing.
   Owner dashboard, minutes. (14, 55)
3. Owner payment details in Render (M-Pesa till/paybill, PayPal.Me, bank,
   Google Pay merchant name) — names only in chat, values in Render. (10, 19)
4. Export v1: JSON/CSV export of workspace + module records from existing
   data; verify counts outside the app. (32, 56)
5. Templates v1: seed owner-approved DM/offer/invoice/content templates as
   records with variables; no sending. (60, 51)
6. Knowledge v1: SOP/price/FAQ notes collections + search over existing
   notes/records; agents cite record id. (53, 25)
7. Subscription + affiliate registries as records (plan, renewal date,
   partner, commission %) with briefing reminders; no billing yet. (46, 50)
8. Reputation log: real feedback/complaint records + satisfaction summary
   in briefing; no fake reviews. (48, 28)
9. Simulation panel: forecast + price/budget what-if from recorded data,
   labelled estimates with kill rules. (57, 33)
10. Evaluation checklist: AI reply/plan/research scenarios scored manually
    per release; record pass/fail. (54, 31)
11. Tax-ready report export: income/expense by category/month from cashbook
    for accountant review; no filing/advice claims. (47, 20)
12. Customer portal view screen from existing portal logic (owner preview
    first, customer login later). (52)

## Tier 2 — medium (days, free tiers, some owner steps)

13. Batch B worker job types: research draft, follow-up draft, briefing,
    content draft — internal only, approval receipts, evidence. (24, 27, 51)
14. CEO loop: approved opportunity → jobs → deliverables → briefing. (24, 25)
15. Daily briefing schedule + sleep-safe notification queue. (16, 26, 59)
16. Backup/restore drill + recovery runbook on clean install. (15, 30, 55)
17. Fraud-monitoring rules: fake proof, duplicate payment, refund abuse
    flags with owner escalation. (58, 14)
18. Website/store/demo generation to publishable artifact, approval before
    publish; branding/catalog records. (Batch C; 17, 49, 60)
19. One verified test payment loop: invoice → proof → cashbook reconcile.
    (10, 19, 46)
20. APK build via existing EAS workflow + TECNO KI5q device test.
    (12, 13, 16, 30, 31) — after Tier 1 wiring is live.

## Tier 3 — hard / paid / external, later (only with owner yes + money)

21. Brave live research decision and key. (15, 17, 31)
22. Meta app + Instagram publishing; WhatsApp API. Currently skipped by
    owner — reopen only on his word. (8, 9, 28, 49, 51)
23. Domain purchase, DNS, hosting, domain email. (21, 22)
24. Payment processor for real Google Pay/card billing, subscription
    auto-billing. (10, 46)
25. Legal/tax professional review, contracts, privacy/terms publication.
    (20, 47)
26. Independent security review, distributed rate limiting, monitoring
    service. (14, 26, 59)
27. Real phone call / wake word service. (16)
28. Multi-staff roles, customer portal login at scale, international
    FX/tax/language expansion. (29, 32, 52)

## Rule for every task

Fast first does not mean fake first: each item still needs tests or live
evidence before it is marked done, and anything that spends, sends,
publishes or signs still needs owner basic yes.
