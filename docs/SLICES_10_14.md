# SATORO GOJO — slices 10–14

Pure-logic modules for the intelligence, operations, integrations and
security sections of the owner completion checklist, plus the release
checklist (slice 14, `docs/SLICE_14_ANDROID.md`). These modules compute and
validate records only. They do not run workers, send messages, connect
accounts, move money or publish anything, and nothing in them should be
described to the owner as doing so until the wiring below is built and
tested end to end.

## Slice 10 — intelligence/analytics (`src/analytics.mjs`)

- `computeBusinessMetrics` / `computeCombinedMetrics`: revenue, expenses,
  profit, orders, completed orders, order value, leads, customers and
  conversion rate per business and combined, summed only from records passed
  in (existing cashbook `Income`/`Expense` entries, order records, customers
  by `Lead`/`Customer` stage). Order value is kept separate from revenue so
  money is never double-counted. Empty input yields zeros/`null` conversion,
  never invented figures.
- Source labelling: every record is `manual` unless it carries explicit
  verified evidence (`sourceVerified` or a verified source type plus an
  `evidenceRef`). Metric sets are labelled `manual` / `mixed` / `verified`.
- `detectSignals`: problem / opportunity / missed-target findings (negative
  profit, thin margin, leads not converting, incomplete orders, revenue
  change vs previous period, target checks), each citing evidence record ids.
  With no data the only finding is `no_data`.
- `buildScheduledReport`: assembles a daily/weekly/monthly report record with
  headline metrics, findings, evidence refs, source disclaimer and next due
  date. `deliveryStatus` is always `not_sent` — assembly only.

### Dashboard / UX presentation (owner decision, 2026-12-24)

The dashboard uses a clean white/black, ChatGPT-like minimal interface:

- White background, black primary text, neutral gray borders and secondary
  text. No decorative colour blocks; colour is reserved for status meaning
  (e.g. error red, success green) and used sparingly.
- Minimal single-column layout: generous whitespace, one clear heading per
  section, metrics as plain labelled values (revenue / expenses / profit /
  orders / leads / conversion) with their source label (`manual` / `mixed` /
  `verified`) shown next to the figures.
- Two top sections, in this order: **Needs attention** (problem and
  missed-target findings, stale approvals, failed jobs) and **Completed**
  (succeeded jobs, met targets, decided approvals). Planned actions never
  appear under Completed.
- Every panel defines all four states explicitly: loading (skeleton or
  spinner with label), empty (plain-language "no records yet" plus the next
  action), success (the data, with evidence refs reachable), and error
  (what failed and a retry action). No blank panels, no fake placeholder
  numbers.
- Small-screen first: the same layout must remain readable and tappable on
  the owner's TECNO phone (see device test script in
  `docs/SLICE_14_ANDROID.md`), with accessible text sizes, sufficient
  contrast on white, and touch targets that do not overlap.

## Slice 11 — operations/automation (`src/operations.mjs`)

- Jobs: `createJob` / `transitionJob` state machine
  (queued → running → succeeded / retry-with-exponential-backoff →
  dead_letter), `dueJobs`, `recoverStaleJobs` (expired worker lease requeues
  or dead-letters), `nextScheduledRun` for interval schedules.
- `evaluateAlerts`: derived monitoring alerts (dead-letter jobs, expired
  leases, stale pending approvals). Alerts are computed, not sent.
- Audit log: `appendAuditLog` / `verifyAuditChain` — append-only,
  sequence-numbered, hash-chained entries. The checksum is tamper-evidence,
  not a security MAC; durable persistence and server-side signing are wiring
  work.
- `createActionReceipt`: planned vs completed external actions are distinct;
  a completed external action requires an `evidenceRef`, and
  `externalEffectConfirmed` is the only field UI wording may key "done" off.
- Approval centre binding: `requiresApproval` (spend / publish / account /
  irreversible, fail-closed on unknown actions), approval requests bound to
  an exact action-scope hash, `canExecuteWithApproval` rejects changed scope
  or expired approvals. An approval record never executes anything itself
  (`executesAction: false`), matching the existing approval register.
- Human handoff: `createHandoff` / `escalateHandoff` / `resolveHandoff`;
  AI may not continue on a handed-off thread until a human resolves it.
- AI cost controls: `recordUsage` / `summariseUsage` ledger with free-tier
  and budget warnings at 80%/100%; past the limit,
  `paidCallNeedsApproval` is true (zero-capital rule). Costs are estimates;
  provider billing is the source of truth.

## Slice 12 — integrations (`src/integrations.mjs`)

- `INTEGRATION_REGISTRY`: WhatsApp, Instagram, Facebook, email, e-commerce,
  payments (incl. M-Pesa), banking, accounting, shipping, CRM — each
  official-route-only, default `not_connected`, with the approval category
  its actions fall under.
- `validateConnectionMetadata` / `connectionStatus`: connection metadata is
  descriptive only (provider, account label, auth method, verified date).
  Secret-like fields anywhere in the record are rejected. A provider counts
  as connected only with a validated record carrying `verifiedAt` and an
  account label; `manual_records` is reported as manual-only, never as a
  live connection.
- `CAPABILITY_SPECS` / `capabilityStatus`: approved additions — voice wake,
  tap-to-talk, spoken briefing, phone call (planned later), push approvals,
  alarm approvals, calendar, email triage, file storage, customer portal —
  each with prerequisites and `not_implemented` status. A capability becomes
  `available` only with recorded passed test evidence (when and on what).

## Slice 13 — security/reliability (`src/security-backup.mjs`)

- Export/import: versioned workspace JSON envelope with checksum;
  `validateWorkspaceExport` / `importWorkspace` reject malformed JSON,
  unknown collections, records without string ids, duplicate ids,
  secret-like fields, oversized imports and checksum mismatches. Merging an
  import stays with the existing workspace-merge/conflict flow.
- Backup/restore: `createBackupRecord` (a backup is unproven until a drill
  passes) and `recordRestoreDrill` (checksum + record counts must match).
- Consent/deletion: consent records with withdrawal (latest record wins),
  deletion records that only claim completion with a named verifier.
- Multi-business roles: owner/admin/member/viewer permission sets checked
  per business via memberships; no global-by-accident access.
- Session/recovery checklist state, rate-limit policy config + decision
  (honestly `distributed: false` until a shared store exists; enforcement is
  backend work on top of the existing auth/origin/header/rate bounds).
- `assessFraudRisk`: fraud/scam signal check before supplier/client payment;
  hard-stop signals or 3+ signals → hold; never guarantees safety.
- `complianceReminders`: Kenya legal/tax/privacy reminders (registration,
  KRA records, Data Protection Act consent/privacy notice, consumer terms,
  employment) — reminders only, not legal advice.
- `conflictRecoveryPlan`: offline/sync conflict steps that preserve both
  sides and never auto-overwrite, complementing the existing
  revision-guarded Supabase sync.

### Security testing checklist (to run before calling slice 13 verified)

1. Export a real workspace; confirm no secret-like field can be exported
   (inject a fake `apiKey` field and confirm refusal).
2. Import round-trip into a clean workspace; confirm record counts match.
3. Tamper one character in the export file; confirm checksum rejection.
4. Import a file with duplicate ids / unknown collection / >5 MB; confirm
   rejection with a readable error.
5. Run a restore drill from the exported backup; record the drill result.
6. Role check: a viewer membership on business B cannot approve/export;
   owner on business A has no rights on business B without a membership.
7. Rate-limit policy: exceed the AI request limit in a test environment and
   confirm the backend (once wired) returns a bounded refusal, not a crash.
8. Confirm backend auth, origin allowlist and security headers still pass
   the existing backend test suite after any wiring change.
9. Independent security review remains outstanding (see incomplete list).

## Wiring notes (not done in these slices — shared files untouched)

- Add the four test files to the `test` script in `package.json` alongside
  the existing backend/account-validation suites.
- Dashboard/intelligence screens: feed workspace records (financeEntries,
  customers, plus orders once an orders collection exists) into
  `computeCombinedMetrics` + `detectSignals`; render per the UX spec above.
  Records need an optional `businessId` for true per-business separation;
  until then unassigned records count toward the selected business.
- Operations screen: persist jobs/audit log/usage ledger/handoffs in the
  workspace (collections already allowed by the export validator), and only
  then build a real worker/scheduler to execute due jobs. Approval UI should
  use `createApprovalRequest` scope binding instead of free-text-only
  approvals before any executor exists.
- Integrations screen: render `listIntegrations` + capability statuses
  truthfully; connecting anything requires the official OAuth/API route and
  owner approval, with credentials held backend-side only.
- Account/settings: export/import buttons, backup + drill records, recovery
  checklist, memberships/roles, consent/deletion records.

## Honest incomplete list

- No UI wiring yet; these are logic modules with tests, not screens.
- No background worker/scheduler runs jobs; no push/alarm delivery; no
  report delivery. Statuses say so (`not_sent`, `not_implemented`).
- No integration is connected; registry defaults are `not_connected`.
- Voice wake/tap-to-talk/spoken briefing/call, calendar, email triage, file
  storage and customer portal are specs with prerequisites, not features.
- Orders have no collection in the current workspace yet; analytics accepts
  order records when they exist.
- Audit checksum is not cryptographic signing; rate limiting is not
  distributed; backup encryption and independent security review are open.
- Android APK still not built/tested — see `docs/SLICE_14_ANDROID.md`.
- Overall project status remains NOT DONE per `docs/PROJECT_STATUS.md`.
