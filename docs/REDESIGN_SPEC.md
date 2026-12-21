# SATORO GOJO Redesign Specification

## Product goal
SATORO GOJO is an autonomous-first business operating system. The owner supervises from a clear mobile control centre; GOJO performs routine research, creation, coordination and management work within granted permissions.

## Operating principles
- Proactive by default: scheduled discovery and monitoring do not wait for a user prompt.
- Zero-capital first: rank opportunities requiring no upfront spend first; show low-cost alternatives only when genuinely necessary.
- Autonomous routine work: research, drafting, building, organising and reporting proceed without repetitive approvals.
- Critical approval gates: payments, purchases, financial commitments, legal commitments, account-security changes and other irreversible/high-impact actions require explicit approval.
- Truthful status: distinguish planned, in-progress, completed, externally published, verified and blocked work. Never fabricate revenue, customers, agent activity or integration status.
- Reinvestment: track actual revenue and costs and recommend reinvestment only from verified available funds.
- Human oversight: the owner can pause agents, revoke integrations and inspect an audit trail.

## Main mobile navigation
Use a clean, readable, ChatGPT-inspired interface with horizontal swipe navigation and visible page indicators/navigation fallback:
1. Executive Dashboard: business portfolio, verified income/expenses/net profit, orders, customers, cash position, active work, alerts and critical approvals.
2. AI Workforce: real agent activity, assignments, outputs, failures, schedules and pause/resume controls. Do not present role labels as functioning agents.
3. Businesses: portfolio, business creation, individual business workspaces and status.
4. Intelligence: proactive opportunity discovery, market/customer/competitor research and evidence.
5. Operations: orders, customers, products/inventory, marketing, finance and support.
6. GOJO: conversational command centre with task execution and artifact history.
7. Settings: integrations/plugins, permissions, security, model/backend configuration, notification and autonomy policies.

## Business discovery and creation
- Scheduled discovery researches evidence-backed opportunities.
- Prioritise $0 startup cost; then rank very-low-cost opportunities.
- Include market, customer problem, target customer, competitor evidence, acquisition channels, operating model, cost assumptions, risks, confidence and sources.
- Automatically prepare a business workspace and digital assets where supported by available tools and free tiers.
- Do not claim a business is launched, registered, selling or earning until the relevant external action is verified.

## Agent execution
- Agents need real backend orchestration, durable job state, retries, logs, outputs and clear ownership.
- Initial specialist capabilities: CEO/orchestrator, research, website/product, marketing, sales/customer support, finance and operations.
- Agents must use connected tools and APIs to perform work; a list of roles or generated task list is not execution.

## Plugins and integrations
Create a plugin registry and settings centre. Each integration must show supported actions, permissions/scopes, connection status, last successful sync, errors and disconnect/revoke controls.
Initial candidates: Gmail, Google Drive/Sheets, WhatsApp Business Platform, Instagram/Meta, ecommerce platform, website hosting/domain, analytics and payment providers.
Use official APIs/OAuth and least-privilege scopes. Do not store provider secrets in the APK. Never bypass platform restrictions. Payments and other critical actions remain approval-gated.

## Data and reporting
- Move business records from device-only storage to an authenticated persistent backend with tenant/user ownership, backups and migration.
- Dashboard metrics must be calculated from real records or connected services; display unavailable/not-connected states rather than invented values.
- Keep an audit log for agent actions, tool calls, approvals and external changes.

## Delivery sequence
1. Architecture and capability audit; preserve current user data and existing working backend.
2. Design system, dashboard and swipe navigation.
3. Backend persistence, jobs/orchestration, audit log and permission policy.
4. Proactive opportunity discovery with evidence and zero-capital ranking.
5. Business creation and artifact generation.
6. Real agent execution and monitoring.
7. Business operations and verified financial reporting.
8. Plugin framework and first supported integrations.
9. Reliability, security, end-to-end testing and Android build.

## Current known limitations from the inspected codebase
- Projects, opportunities, tasks, customers, finance entries, approvals and notes are stored in AsyncStorage on one device.
- Opportunity approval creates a local project and three starter tasks; it does not research or launch a business.
- Workforce currently displays specialist role descriptions and manual task completion; agents are not independent background workers.
- Finance is a manually entered cashbook, not connected to banks or payment providers.
- CEO planning and execution generate AI plans/drafts; generated work is not automatically published or executed in external services.
- No plugin registry or external business integrations were found in the inspected screens.
- Existing app styling is purple/dark and navigation is currently separate routed screens rather than a swipe-first workspace.

## Implementation notes — redesign branch
The following interface and local workflows have now been added on `gojo-redesign`:
- Seven horizontal swipe workspaces, with vertical scrolling inside each page and routed access to GOJO and Settings.
- Executive dashboard metrics for locally recorded income/expenses, projects, tasks, customers, sales orders, inventory and pending approvals. These are not live bank or commerce metrics.
- GOJO-assisted zero-capital-first opportunity shortlist generation and AI business launch plans that create local projects and specialist task queues.
- Workforce action that sends up to 20 open tasks to the existing AI execution endpoint and stores generated internal deliverables locally.
- Intelligence action that generates and saves an AI research brief.
- Local product inventory and sales-order register, including stock reservation and restoration when an order is cancelled. No payment, shipping or customer notification is performed.
- Settings and an integration directory describing intended providers and their permission requirements. No provider OAuth connections are active yet.
- GitHub Actions validation workflow added for TypeScript, backend tests and web export. A workflow run has not yet been observed, so validation remains unconfirmed.

## Remaining blockers before release
- Run and fix TypeScript, backend and web-build checks; then test navigation and core flows on Android.
- Implement authenticated persistent cloud storage and migration of existing local records.
- Implement a durable job queue, real scheduled opportunity research, agent logs, retries, pause/resume and audit trail.
- Build real provider OAuth connections and server-side integrations with least-privilege scopes and disconnect controls.
- Implement real website/store generation and publishing through supported connected services.
- Connect verified order, payment, inventory and financial data sources where the owner authorises them.
- Add end-to-end tests and build a new Android APK only after validation.
