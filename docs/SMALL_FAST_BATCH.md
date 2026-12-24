# Small-fast batch (2026-12-24) — status NOT DONE

Owner instruction: handle all small small things fast fast, hard ones together after.

## Done in this batch (code + tests, no spend/deploy/send/publish)
1. `src/small-fast.mjs` — hard owner-steps registry (fast-first), `nextActions`
   (unfinished/unskipped, shortest first), honest `readiness` (never DONE with
   blockers), sleep-safe `notificationDigest` (dedupe, held while sleeping, no
   alarm), `exportManifest` counts + checksum verify, `staleDocs` flagging,
   `commandSummary` from real records only (no fake numbers).
2. `src/small-fast.test.mjs` — wired into `npm test` via `src/*.test.mjs` glob.
3. `docs/OWNER_HARD_STEPS.md` — the hard list, numbered, for owner sessions.

## Already done before this batch (verified earlier, preserved)
1. Supabase/Render env, approval secret, redeploy, login, Gemini live AI, sync.
2. Worker green tick, swipe white/black interface, girl voice config.
3. Payments code (Google Pay TEST/PayPal/M-Pesa/bank/cash), Expo token added.
4. Batch A briefing/multi-business, Core23, Autonomous17, fast-tier — merged.
5. Requirements 1-33 and 46-60 tracked; 34-45 never supplied.

## Hard / owner / external — NOT done, do together
1. Deploy latest main on Render (web + backend).
2. Supabase Auth redirect fix (localhost:3000 -> web app URL).
3. Payment details in Render + one verified test payment.
4. Brave key/pricing decision (live research hypothesis-only until then).
5. APK build workflow, then TECNO KI5q device test.
6. Requirements 34-45 from owner.
7. Meta (8) + WhatsApp (9) skipped by owner — reopen only if he asks.
8. Domain/hosting/email, payment processor, legal/tax, phone-call service —
   spend decisions after first client money.
