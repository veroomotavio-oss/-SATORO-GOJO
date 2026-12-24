# GOJO AI Agent — implementation roadmap

## Product rule
Free-first until revenue. Keep local workspace features usable without a paid AI key. Never put provider or Supabase service-role secrets in the Expo client.

## Stage 1 — Agent foundation (implemented)
- GOJO workspace, chat and task intake.
- Structured CEO planning with specialist workstreams.
- Local-first project, task and opportunity storage.

## Stage 2 — Secure AI gateway (implemented in code; live service verification remains deployment-dependent)
- Server-side OpenAI and Gemini provider adapters.
- Backend-held credentials, request limits and bounded retries for transient provider failures.
- Structured response validation for plans, discovery and specialist deliverables.
- All app-to-backend requests, including backend health/status checks and live provider tests in AI Connection, use a shared 45-second abort timeout and a user-readable timeout error to prevent indefinite loading when connectivity stalls.
- Live provider availability and usage costs still depend on the owner's provider account and backend configuration.

## Stage 3 — Opportunity discovery (implemented with clear limits)
- Generate three zero-capital-first business proposals with validation steps, assumptions and risks.
- Save an option into the opportunity workflow; owner approval is required before creating a project.
- These are AI-generated hypotheses, not live market research, verified customer demand or guaranteed income.

## Stage 4 — Cloud workspace and agent history (implemented; deployment verification remains)
- Supabase account sign-in and refresh foundation.
- Owner-scoped cloud workspace with Row Level Security.
- Local-first specialist run history with optional owner-scoped cloud sync.
- First sync merges remote and local-only records rather than replacing the local workspace.
- Chat history remains device-local. Production multi-device conflict resolution and operational monitoring still need further hardening.

## Stage 5 — Business operations (partially implemented)
- Customer and lead records, task queues, cashbook entries and an owner approval register.
- Dashboard metrics for projects, opportunities, open tasks, customers and pending approvals.
- Invoices, payment processing, automated bookkeeping and verified financial reporting are not implemented.

## Stage 6 — Integrations and execution (not yet complete)
- Add official provider integrations with scoped permissions.
- Prepare website, email and messaging drafts before any external action.
- External publishing, messaging, account changes and spending require explicit owner approval.
- Exact browser-origin allowlisting is implemented; web deployments must set `ALLOWED_ORIGINS` to their exact HTTPS origins. Native app requests without an Origin header remain supported.
- Add audit logging, persistent rate limits, monitoring, backups and recovery procedures.

## Stage 7 — Controlled autonomy (not yet complete)
- User-configurable read-only, prepare-for-approval and approved-automation modes.
- No claim of independent background work until a real scheduler, worker, monitoring and recovery path are implemented.
- Confirm before external communication, purchases, financial transfers, account changes or irreversible actions.

## Acceptance rule
A capability is complete only after it is implemented, tested against its real service, deployed where required and its limitations are documented.
