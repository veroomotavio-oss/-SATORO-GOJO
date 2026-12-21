# SATORO GOJO — product and autonomy roadmap

## Product rule
Build a practical, free-first business operating system. Never present an AI suggestion or generated draft as verified research or completed external work. Keep provider secrets on the server. Sensitive actions always require explicit owner approval.

## Implemented foundation
- Expo Android/web app with dashboard, GOJO chat, Discovery, Build, Workforce, Intelligence, Operations, Plugins and Settings workspaces.
- Server-side provider-neutral AI gateway with protected endpoints for chat, planning, opportunity discovery and specialist draft generation.
- Structured CEO plans and specialist workstreams; accepted tasks can be added to the local workspace.
- Three-option opportunity shortlist with recommendation, cost/pricing assumptions, risks, first tests and key unknowns.
- Opportunity approval creates a project and specialist tasks; GOJO can prepare internal first-draft business materials.
- Specialist workforce can generate internal deliverables for queued tasks.
- Local workspace records for opportunities, projects, tasks, notes, customers, finance, approvals, products and orders.
- Owner Approval Centre with Pending, Approved and Rejected views; approval status is explicitly separate from actual external execution.
- Local activity history for key workspace mutations, capped at 500 records and included in validated workspace backups; this is not a tamper-proof server audit log.
- Workforce tasks remain open until the owner records review evidence and marks them complete; owners can record a blocker reason, clear blockers when resolved, blocked tasks are excluded from specialist execution until cleared, and a specialist workload panel separates ready and blocked assignments. Each task can be assigned to a named specialist or left on automatic routing, with assignments and review evidence retained in local workspace backups.
- Project lifecycle controls (Planning, Active, Complete), task progress display and shareable project status reports listing open and reviewed tasks.
- Saved specialist-run history is visible in Workforce, with timestamps and deliverable summaries retained locally.
- Operations snapshot for leads, pending orders, low stock and manually recorded net finances.
- Sales-order lifecycle guards prevent invalid status jumps, prevent cancelling completed orders and restore reserved stock only for eligible pre-completion cancellations; reopening a cancelled order rechecks stock.
- Manual inventory adjustments support guarded +1/-1 corrections, prevent negative stock and create local Activity History entries.
- Local JSON backup/restore with record validation.
- Owner autonomy preferences are stored locally; the UI clearly states that background scheduling is not active.
- Backend syntax/tests and TypeScript/web-export validation are run through GitHub Actions.

## Current boundaries — not implemented yet
- No durable cloud database, user accounts, cross-device sync or server-side job history.
- No always-on scheduler, background worker, proactive scouting or agent pause/resume.
- Discovery currently creates AI-generated hypotheses; it does not perform live web research or verify market demand.
- No connected Gmail, WhatsApp Business, Instagram, Drive, Sheets, Shopify or payment-provider accounts.
- No external publishing, customer messaging, purchasing, payments, business registration or account changes.
- No complete append-only audit log or production-grade per-user authorization model.
- Local workspace data and saved agent runs can be lost if the device/app data is removed without a backup.

## Next build stages

### Stage A — reliable business workspace
- Finish project lifecycle, operational health indicators and backup integrity.
- Add regression coverage for blocked-task workflows and stronger recovery tests for task-review metadata.
- Add stronger workspace data migration and recovery tests.

### Stage B — durable autonomy foundation
- Introduce authenticated owner accounts and a persistent database.
- Move jobs, approvals, preferences and run history to server-side storage.
- Add a durable queue/worker, scheduled jobs, retries, cancellation, pause/resume and visible run states.
- Add an append-only activity/audit trail so every agent action can be reviewed.

### Stage C — evidence-based opportunity research
- Add a real search/research provider with source URLs, retrieval timestamps and citations.
- Separate sourced facts from assumptions and AI recommendations.
- Track validation experiments, customer evidence and reasons to reject or archive opportunities.

### Stage D — approved business execution
- Connect official integrations one at a time using OAuth or supported provider authorization.
- Start with read-only access and draft creation.
- Add approval-gated actions only after permission checks, scoped access, audit records, rate limits and recovery paths are tested.
- Payments, purchases, publishing, external messages, legal/financial commitments and irreversible actions remain approval-gated.

### Stage E — monitoring and improvement
- Add business-specific KPIs, goals, scheduled reports and exception alerts.
- Let GOJO recommend changes based on connected, verified performance data.
- Keep a human owner in control of strategy, permissions and sensitive actions.

## Acceptance rule
A capability is complete only when the code is implemented, automated checks pass, real service behavior is tested where applicable, and limitations are clearly documented. Never mark a planned integration, background agent or external action as live before it is verified.
