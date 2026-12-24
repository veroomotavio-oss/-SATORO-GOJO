# SATORO GOJO — Vision requirements 14–33 (2026-12-24)

Extension of the 13-area vision audit (`docs/VISION_GAP_AUDIT_2026-12-24.md`).
Status overall: **NOT DONE**. Each requirement lists what GOJO must do,
where it stands today, and the evidence required before it can be marked
done. Meta/WhatsApp remain skipped by owner, Brave pending owner decision,
no spend without owner approval, no alarms while owner is sleeping.

14. **Security** — Owner-only access, secrets server-side only, RLS, signed
    approvals, audit chain, rate limiting, fraud checks before payments.
    Today: PARTIAL (auth/cloud/approval-signing verified live; rate limit,
    audit and fraud logic in code). Missing: Supabase Auth redirect fix
    (`localhost:3000` → web URL), distributed rate limiting, secret rotation
    drill, independent security review. Evidence: live config checks +
    review report + redirect test email landing on the web app.

15. **Backup** — Owner-controlled encrypted backup, import/export, restore.
    Today: PARTIAL (encrypted backup + import/export models, local conflict
    archive). Missing: scheduled backup, restore drill on a clean device.
    Evidence: dated backup file restored and records verified.

16. **Notifications** — Interrupt owner only for money, replies, deadlines
    and basic approvals; sleep-safe queueing; voice alert in chosen girl
    Satoro Gojo voice. Today: PARTIAL (alert/approval models, attention
    queue in briefing; Muse-side alarms/voice notes exist outside the app).
    Missing: in-app push, wake word, real phone call (paid service later).
    Evidence: device test on TECNO KI5q, no alarm while sleeping.

17. **Customer acquisition** — Find prospects (e.g. businesses with no
    website), score evidence, permission-first outreach, follow-ups.
    Today: PARTIAL (discovery hypotheses, CRM leads, follow-up reminders;
    real outreach currently runs through Muse, not GOJO itself). Missing:
    Brave live research decision, in-app lead source, sending channels
    (Meta skipped). Evidence: sourced prospect list + approved outreach +
    recorded replies.

18. **Suppliers** — Supplier records, quotes, landed cost, fraud checks,
    purchase orders gated by approval. Today: PARTIAL (supply-chain module;
    Batch A inventory UI + low-stock briefing). Missing: live supplier
    communication, sample/PO execution evidence. Evidence: real quote →
    fraud check → approved order → received stock record.

19. **Orders** — Order capture, payment proof, fulfilment, delivery status,
    refunds/disputes. Today: PARTIAL (order/invoice/refund logic, briefing
    counts/outstanding). Missing: checkout, live payment loop (item 10),
    carrier/delivery integration. Evidence: test order paid, proof verified,
    cashbook reconciled.

20. **Legal / compliance** — Kenya business registration, tax, privacy,
    consent, data deletion, contracts/invoices that do not overclaim.
    Today: PARTIAL (compliance reminder model). Missing: real legal/tax
    review, live privacy/terms pages, contract templates approved by owner.
    Evidence: published policies + owner-approved templates; GOJO must not
    present itself as a lawyer/accountant.

21. **Domains / hosting** — Buy/connect domain, DNS, hosting, SSL for
    approved business websites/stores. Today: MISSING (`not_connected` in
    code; drafts only). Missing: registrar/hosting account and spend
    approval after first deposit. Evidence: live domain serving the approved
    site with HTTPS.

22. **Email** — Business inbox triage, draft replies, sending with approval,
    support/lead capture from email. Today: PARTIAL (triage model; Gmail is
    reachable through Muse, not inside GOJO). Missing: in-app inbox/send
    integration and domain email. Evidence: test email received, triaged,
    owner-approved reply sent.

23. **Documents / files** — Store contracts, invoices, media, product files;
    search and attach to businesses/customers/orders. Today: PARTIAL (notes
    + file-storage model). Missing: real upload/storage/retrieval in app
    with access control. Evidence: file uploaded on one device, opened on
    another, owner-only access verified.

24. **Workflow automation** — CEO agent turns approved goals into jobs;
    worker executes routine internal jobs with leases, retries, dead-letter
    and evidence receipts. Today: PARTIAL (worker heartbeat live every
    15 min; Batch A job records + queue stats). Missing: Batch B job types
    (research/follow-up/briefing/content drafts) and CEO loop. Evidence:
    approved opportunity → jobs created → deliverables recorded → briefing.

25. **Shared memory** — All agents share one business memory: records,
    decisions, customer history, preferences; editable by owner.
    Today: PARTIAL (cloud-synced workspace + moduleRecords, Batch A business
    scoping). Missing: agent memory semantics beyond records, memory review/
    correction UI. Evidence: agent answer cites stored record; owner edits
    memory and next run uses the correction.

26. **Monitoring** — Health, worker heartbeat, error tracking, cost/usage
    warnings, uptime alerts (sleep-safe). Today: PARTIAL (`/health`, worker
    heartbeat, analytics signals, cost-control model). Missing: external
    uptime/error monitoring and alert routing. Evidence: forced failure
    detected and reported with recovery.

27. **Approvals** — Basic yes/no for spend, publish, send, contracts and
    irreversible actions; approved patterns run without nagging; every
    approval produces a signed receipt with evidence. Today: PARTIAL
    (register, receipts/signing, briefing attention queue). Missing:
    approval → execution dispatch. Evidence: approved action executes once,
    receipt shows result; rejected action never runs.

28. **Customer support** — Answer common questions, bookings/reminders,
    human handoff for complaints/disputes. Today: PARTIAL (support triage +
    handoff models). Missing: live channels (WhatsApp skipped, Meta
    skipped), response-time tracking. Evidence: test enquiry resolved or
    handed off with full history.

29. **International** — Kenya + Qatar operation: currencies (KES/QAR),
    timezones, languages, local payment methods, cross-border rules.
    Today: PARTIAL (currency fields, KES default, timezone-aware schedules
    in Muse). Missing: FX handling, multi-currency reporting, localized
    templates. Evidence: KES and QAR records reported separately and
    combined without mixing.

30. **Continuity / offline** — Local-first work, offline queue, sync
    conflict recovery, disaster recovery if phone/server is lost.
    Today: PARTIAL (local-first workspace, revision-guarded sync, conflict
    archive, offline model). Missing: offline device test, recovery drill.
    Evidence: airplane-mode edits sync cleanly; fresh install restores data.

31. **Verification** — No feature claimed without tests + live evidence;
    checklist gates stay NOT DONE until verified. Today: PARTIAL (~290 test
    cases, CI typecheck, evidence gates, this audit). Missing: per-area live
    evidence, APK + TECNO KI5q test (items 12–13). Evidence: signed-off
    checklist with links to runs/screenshots/records.

32. **Ownership / portability** — Owner owns code, data, accounts and
    customer relationships; full export; account/data deletion; no lock-in.
    Today: PARTIAL (owner GitHub repo, owner Supabase/Render/Expo accounts,
    export model). Missing: one-tap full export, deletion flow, roles if
    staff are added. Evidence: export opened outside GOJO; deletion test on
    a throwaway account.

33. **Self-improvement** — Learn from recorded results: which offers,
    content and prices worked; recommend next experiments; never change
    prices/spend/publish without approval. Today: PARTIAL (analytics
    signals, Batch A growth/reinvestment recommendation). Missing: feedback
    loop from outcomes to recommendations, evaluation set, safe change
    proposals. Evidence: recommendation cites recorded results; owner
    approves experiment; outcome recorded and compared.

## Batch mapping

- Batch A (this PR): wiring + business scoping — supports 17, 18, 19, 24,
  25, 27, 33 partially.
- Batch B: execution/worker job types + CEO loop — 16, 24, 25, 27, 33.
- Batch C: website/store generation — 17, 21, 23.
- Batch D: money loop — 18, 19, 29.
- Batch E: Brave decision — 17, 31.
- Batch F: release — 14, 15, 16, 26, 30, 31, 32 (redirect fix, APK,
  TECNO KI5q test, backup/restore drill).
- Owner-gated later: 20 legal review, 21 domain spend, 22 domain email,
  28 WhatsApp/Meta if owner reopens them.

DONE only when every requirement 1–33 has live evidence or is explicitly
excluded by the owner. Until then: **NOT DONE**.
