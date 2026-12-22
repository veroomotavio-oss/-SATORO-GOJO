# GOJO AI Agent — implementation roadmap

## Product rule
Free-first until revenue. Keep the app usable without a paid AI key. Do not put provider secrets in the Expo client.

## Stage 1 — Agent foundation (current commit)
- Agent workspace screen.
- Task intake connected to the existing local project/task store.
- Explicit provider disconnected state; no fake AI replies or claimed autonomous actions.

## Stage 2 — Secure AI gateway
- Add a small server-side API with provider-neutral adapter interface.
- Keep keys in server environment variables.
- Add usage limits, error handling and cost visibility.
- Start with a genuinely free/local option where feasible; compare current free tiers before selecting a provider.

## Stage 3 — Opportunity discovery
- Generate three zero-capital-first proposals with assumptions, validation steps and risks.
- Keep proposals separate from approved projects; owner approval is required before creating a project.
- Current limitation: model-generated options are not live market research and must not be presented as verified demand.

## Stage 4 — Verified market research
- Add approved live research sources and citations before calling an opportunity researched or validated.
- Compare local market requirements and platform restrictions; never present model-generated estimates as verified facts.

## Stage 5 — Business operations
- Customer/contact records, offers, project pipeline, invoices and basic reporting.
- Cloud database and authentication before multi-device or multi-user use.

## Stage 6 — Integrations and execution
- Official provider integrations only.
- Email and messaging drafts first; sending requires user approval.
- Payment links/invoices via a payment processor; never store card details.
- Audit log, permissions, rate limits and spending caps.

## Stage 7 — Controlled autonomy
- User-configurable permissions.
- Read-only, prepare-for-approval and approved-automation modes.
- Confirm before external communication, purchases, financial transfers, account changes or irreversible actions.

## Acceptance rule
A capability is marked complete only after it is implemented, tested against its real service and its limits are documented.
