# GOJO AI Agent — implementation roadmap

## Product rule
Free-first until revenue. The workspace remains useful without a paid AI key. Provider credentials and the Supabase service-role key stay on the backend host.

## Implemented foundation
- GOJO chat, structured CEO planning and specialist-role draft generation through the server-side AI gateway.
- Automatic generation of three zero-capital-first opportunity proposals; these are AI hypotheses, not live market research or verified customer demand.
- Project creation, prioritized task queues, task completion, notes, customer/lead records, a manual cashbook and an owner approval register.
- Local workspace persistence plus optional authenticated, owner-scoped Supabase workspace sync.
- Local-first specialist run history with optional owner-scoped cloud history through authenticated /api/runs endpoints.
- Bounded retry handling for transient AI provider HTTP, network and timeout failures.
- Backend regression tests, TypeScript type checking and web production export in CI.

## Current limits — not complete
- Opportunity discovery does not browse live sources, cite current market evidence, verify demand, confirm competitor prices or establish legal requirements.
- Specialist roles create internal plans, drafts and analyses. They are not independent background workers and do not autonomously create or operate businesses.
- The app does not publish websites, send messages, hire people, spend money, move funds or operate external accounts.
- AI chat history remains device-local. Cloud workspace and run-history features require the owner's Supabase project, schema and private backend environment variables.
- A successful GitHub build does not prove that the live Render backend, provider credentials, Supabase project or installed Android app are correctly configured.

## Next stages
1. **Live research:** approved web/data sources, citations, freshness indicators and evidence-backed local market checks.
2. **Operational execution:** website/content preparation and customer workflows, with official integrations and auditable owner permissions.
3. **Background work:** durable job queue, scheduled workers, retry/dead-letter handling, monitoring and clear run status.
4. **Controlled autonomy:** read-only, prepare-for-approval and explicitly authorized automation modes. Require owner approval for external communication, spending, account changes and irreversible actions.
5. **Production hardening:** persistent rate limiting, strict origin policy, audit logging, backup/restore drills, account recovery and security review.

## Acceptance rule
Mark a capability complete only after it is implemented, tested against its real service and its limitations are documented. Never describe a generated proposal or draft as a verified result or completed external action.
