# Slices 3–5 — Business builder, AI workforce, task/project management

Pure JavaScript state modules (`.mjs` + `.d.mts` + `node:test`), following the
existing `src/account-validation.mjs` pattern. No network, no timers, no
persistence, no spending, no external execution inside these modules. Every
function is pure: it returns new objects and never mutates its input, so the
results can be stored in the existing local + Supabase workspace sync as-is.

Owner checklist sections covered: *business creation & website builder* (3),
*AI workforce* (4), *task/project management* (5). Nothing beyond the
checklist was invented; incomplete capabilities are labelled incomplete below
and in the data itself (`draft`, `spec_only`, `not_connected`, `unchecked`).

## Slice 3 — `src/business-builder.mjs`

From an **Approved** opportunity only (throws otherwise — the owner's
approval gate is not bypassed) it creates a business project **draft**:

- Name options derived from the opportunity title, each marked
  `availability: 'unchecked'` with domain candidates. Availability is not
  checked and must be verified before use.
- Branding basics (tone, palette, logo brief; `logoState: 'not_created'`).
- Plan/strategy sections (offer, audience, problem, pricing, channels,
  operations, risks, first 30 days); empty ones are `needs_input`, seeded
  ones are `draft` — never presented as finished.
- Website/store draft structure: pages (home, catalogue, about, contact,
  checkout), landing headline/CTA, catalogue items (seeded item has
  `priceMinor: null` — a price is never invented; owner sets it in minor
  units, e.g. KES cents), and a checkout-flow **spec** (`spec_only`,
  `provider: null`).
- Domain/hosting checklist with `requiresApproval` / `requiresSpend` flags
  (domain registration and checkout connection are spend + approval).
- Order/activity connection spec: order states and which existing workspace
  collections each event would write to (`customers`, `financeEntries`,
  project activity). Spec only.
- Verification checklist + `draftReadiness()` blockers.
- Approval gate: `requestPublishApproval()` returns an `ApprovalRequest`-
  shaped record for the existing approvals list. Approving moves the draft
  to `approved_to_publish` — still **not published, not connected**.
  `markPublished()` / `markConnected()` only *record* a verified external
  fact and require prior approval plus evidence (https URL + verified-at;
  checkout additionally requires `testPaymentVerified: true`).
- `toProject()` emits the existing `Project` shape for `src/workspace.tsx`.

## Slice 4 — `src/workforce.mjs`

- Agent roster: CEO, research, website, marketing, sales, finance — same
  roles already shown in `app/workforce.tsx`, each naming its external
  actions (post, send, publish, spend, pay…).
- Job = assignment with owner (agent), deadline, priority, deliverable spec,
  optional project/task link, optional `externalAction`.
- Queue state machine over `{ jobs, runs, deliverables }`:
  `Queued/Scheduled → Running → Completed | RetryScheduled | Failed`,
  plus `Blocked`, `Cancelled`. `claimNextJob()` picks due jobs by priority,
  then deadline, then age. `failJob()` retries with capped exponential
  backoff (`backoffMs`), then fails permanently. `recoverStaleJobs()`
  re-queues jobs stuck in `Running` past a lease (app closed / worker died).
- Run history records every claim, success, failure, retry, recovery,
  block and cancellation.
- **No fake execution:** completing a job records a deliverable record only.
  A job with an `externalAction` cannot complete without an owner approval
  receipt naming that exact action, and even then the module only records
  that approval existed (`externalEffect: 'approved:<action>'`); it performs
  no sending/posting/publishing/spending itself.

## Slice 5 — `src/project-tasks.mjs`

- Statuses `Pending / In Progress / Blocked / Completed` with validated
  transitions (Blocked cannot jump straight to Completed; Completed →
  Pending is a reopen).
- Assignee AI/human/unassigned, deadlines, priorities, milestones,
  dependencies with cycle detection (`addDependency` rejects self-deps,
  unknown ids and cycles), `blockedBy` / `readyTasks`, deliverable
  attachment **metadata** (`metadata_only` vs `referenced` — file storage
  is a separate slice), full activity history, overdue/due-soon detection,
  milestone and project progress.
- Backward compatible: extended tasks keep every legacy field;
  `fromLegacyTask()` maps `done` → Completed/Pending, `toLegacyTask()`
  strips back to the exact existing `Task` shape, and `done` is kept in
  sync with status by every function. Starting/completing a task whose
  dependencies are incomplete is refused when the task list is supplied.

## Wiring needed (not done here — shared files untouched)

1. `src/workspace.tsx`: add `businessDrafts`, `workforceQueue` (or jobs/
   runs/deliverables) and `milestones` to the store, local storage key
   payload and Supabase sync payload; widen `Task` to the extended shape
   (old records migrate via `fromLegacyTask` on load). Conflict detection
   lists must include the new collections.
2. `app/build.tsx`: "Build business" action on an Approved opportunity →
   `createBusinessDraft` + `toProject`; draft editor for name/branding/
   plan/catalogue; readiness blockers; request-approval button feeding the
   existing approvals list; publish/connect evidence forms.
3. `app/workforce.tsx`: replace the static roster with live queue state —
   assign job form, claim/complete/fail/block actions, run history,
   deliverables, `queueStats`. Until a server worker exists, claiming is
   manual/in-app; label it that way in the UI.
4. `app/project/[id].tsx` + task UI: status picker, assignee, due date,
   milestone, dependencies, deliverables, activity, overdue highlighting.
5. `package.json` test script: add the three new test files.
6. Approval receipts: when an approval is decided in the app, persist a
   receipt `{ approvalId, action, status, decidedAt }` so workforce jobs
   and the builder gate can consume it.
7. UI theme (owner decision, dashboard/UX): clean white/black,
   ChatGPT-like minimal interface — white background, black text, neutral
   gray borders, minimal styling. No purple/gold theme. Applies to the
   build, workforce and project screens above and to `src/ui.tsx`
   (`Page`/`Panel`/`Field`/`Action`/`Item`/`Empty`) when they are wired;
   status/priority/overdue states must read clearly in black/gray without
   relying on colour alone. The pure modules carry no styling and are
   unchanged by this decision.

## Honest incomplete (not built, not claimed)

- **Real hosting/domain/checkout:** no site is published, no domain is
  registered, no payment provider (incl. M-Pesa) is connected, no orders
  can be taken. The builder produces drafts and checklists only; each real
  step needs owner approval, possibly spend, and end-to-end verification.
- **Persistent server workers:** the queue is a pure state machine. Jobs do
  not run in the background, on a schedule, or while the app is closed.
  That needs a server worker (e.g. a Render worker service — a paid/free-
  tier decision for the owner) plus a job-claiming API with auth, and a
  decision on which AI/API keys workers may use and their cost controls.
- **Push notifications / alarms for approvals, deadlines and job failures:**
  not implemented; overdue/blocked states are computed, not pushed.
- **Agent intelligence:** agents are roles + assignment/queue records. No
  LLM calls, research, copywriting or planning happen in these modules;
  a caller must produce deliverable content.
- **File storage for deliverables:** metadata/references only.
- **Name/domain/handle availability, business registration, tax/legal
  setup:** unchecked; checklist items only.

## Tests

```sh
node --test src/business-builder.test.mjs src/workforce.test.mjs src/project-tasks.test.mjs
```
