# GOJO AI Agent — implementation roadmap

## Product rule
Free-first until revenue. Keep the app usable without a paid AI key. Do not put provider secrets in the Expo client.

## Stage 1 — Agent foundation (implemented)
- Agent workspace screen.
- Task intake connected to the existing local project/task store.
- Explicit provider disconnected state; no fake AI replies or claimed autonomous actions.

## Stage 2 — Secure AI gateway (implemented; live deployment verification remains owner-dependent)
- Add a small server-side API with provider-neutral adapter interface.
- Keep keys in server environment variables.
- Add usage limits, error handling and cost visibility.
- Start with a genuinely free/local option where feasible; compare current free tiers before selecting a provider.

## Stage 3 — Agent planning (implemented)
- Chat interface and conversation history.
- Structured plan output: objective, steps, required inputs, risks and approval points.
- Bounded retry handling for transient provider HTTP, network and timeout failures.
- Gemini JSON response schemas for planning and specialist deliverables.
- Specialist approval requirements are copied into the owner approval register as review records.
- Convert accepted steps into workspace tasks.

## Stage 4 — Business operations (partially implemented)
- Customer/contact records, offers, project pipeline, invoices and basic reporting.
- Supabase cloud workspace, account sign-in and refresh foundation; first cloud sync merges local-only records rather than overwriting them.
- Multi-device conflict resolution and production-grade per-user authorization still need hardening.

## Stage 5 — Integrations and execution (not yet complete)
- Official provider integrations only.
- Email and messaging drafts first; sending requires user approval.
- Payment links/invoices via a payment processor; never store card details.
- Audit log, permissions, rate limits and spending caps.

## Stage 6 — Controlled autonomy (not yet complete)
- User-configurable permissions.
- Read-only, prepare-for-approval and approved-automation modes.
- Confirm before external communication, purchases, financial transfers, account changes or irreversible actions.

## Acceptance rule
A capability is marked complete only after it is implemented, tested against its real service and its limits are documented.
