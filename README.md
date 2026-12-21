# SATORO GOJO

A black-and-purple business workspace for web and Android, built with Expo and React Native.

## Current foundation

- Capture business opportunities with a target audience, customer problem and proposed solution.
- Direct opportunity discovery by business category and target market, then compare exactly three options with an AI recommendation, cost/pricing assumptions, risks and free first tests. These are hypotheses, not verified market research.
- Approve an opportunity to create a project, specialist tasks and initial internal business drafts.
- Create projects, assign prioritized tasks, set task deadlines, flag overdue work, update project lifecycle status and monitor task completion.
- Track open and completed work; workforce completion is an explicit owner review action.
- Review, approve or reject sensitive-action requests in a dedicated Approval Centre; approval records permission but does not perform the external action.
- Review up to 500 timestamped local activity records covering key workspace changes, including deadline changes; activity history is included in backups and is not represented as a tamper-proof cloud audit log.
- Enforce a safe local sales-order lifecycle: Pending → Processing → Completed, with cancellation and stock restoration only before completion; orders with recorded payments cannot be cancelled until a linked refund workflow exists, protecting cashbook accuracy; cancelled orders can be reopened only when stock is available.
- Save and organize research, customer insights, decisions, finance and marketing notes.
- Track customer follow-up dates, prioritise overdue leads, and keep a timestamped interaction history for calls, messages and meetings. Set an individual low-stock alert threshold for each product; older inventory records retain a default threshold of five units. Reconcile a physical stock count to an exact quantity with a mandatory reason recorded in Activity History. Record or update an optional purchase cost for each product, including products already in the inventory, alongside its selling price and stock quantity. Receive stock against a named supplier/source for purchases already paid, with a whole-number quantity and unit purchase cost; received quantities update on-hand stock and a corresponding Inventory purchase expense is posted automatically to the cashbook. Unpaid supplier bills and accounts payable are not yet tracked. Positive purchase costs update the product's weighted-average unit cost when the existing stock cost is known (or when opening stock is zero); if existing stock cost is unknown, the app preserves that unknown value rather than inventing a weighted average. Zero-cost receipts do not create a zero-value cashbook entry. View total units on hand, estimated stock value at listed selling prices, recorded stock cost and estimated gross margin for products with known purchase costs; products without a cost entry are excluded from cost and margin estimates. These are inventory planning estimates, not audited accounting valuations. View products at or below reorder levels and the units needed to reach those alert levels. Share a reorder list showing each affected product's current quantity, configured alert level, suggested top-up quantity and estimated replenishment cost where purchase cost is known; the list is a planning aid, not a supplier purchase order. Review operating indicators for leads, upcoming follow-ups, pending orders, low stock and manually recorded net finances. The operations snapshot also separates open order pipeline value from completed order value; these are order-register figures, not verified payments or cash received. Owners can share a consolidated operations report covering customer follow-ups, order pipeline, inventory and manual cashbook figures, with limitations clearly stated. Sales orders support manual full or partial payment entries, retain a dated receipt history for each payment, show the remaining balance and distinguish unpaid, partially paid and paid orders. Each newly recorded order payment is automatically posted as income in the cashbook under Sales payment, preventing the order ledger and cashbook from drifting apart; do not enter the same receipt twice. Historical payments are not backfilled automatically. Each order can also produce a shareable order summary with customer, item, quantity, status, total, recorded payments and outstanding balance; it is clearly labelled as a manual summary rather than a tax invoice or verified receipt. Older orders with cumulative payment totals remain compatible. These entries are local records and do not process or verify a payment.
- Share a cashbook report containing recorded income, expenses and net totals, with a clear manual-records disclaimer.
- Apply proportionate, age-aware safeguards to AI-generated business ideas and plans. Adult involvement is reserved for users who are not legally eligible to independently handle contracts, accounts or spending; ordinary business planning remains available.
- Validate workspace backup records before restoring them.
- Local persistence through AsyncStorage.
- **GOJO AI Agent:** secured backend chat bridge, CEO goal planner, specialist workstream plans, risk/approval lists, and task queue handoff. The planner proposes work; it does not claim that specialist agents have executed it.

## Free-first AI-agent roadmap

The app now includes a provider-neutral server bridge and CEO planning endpoint. The backend must still be deployed and configured with a provider key/model before live AI requests work. We will keep the architecture free-first; AI provider usage may have a cost, and ChatGPT subscriptions do not include API usage.

Planned stages:
1. **Foundation added:** server-side AI gateway, protected chat endpoint, CEO planning endpoint, app connection screen and specialist workstream planning.
2. **Execution foundation added:** specialist roles generate internal drafts and analyses from an approved plan; the app saves up to 20 recent run outputs locally.
3. **Deployment verification pending:** configure server secrets and verify live chat, planning and execution end to end.
4. Persistent server-side agent runs, cross-device task assignment, activity history and approval inbox.
5. Business CRM, offers, invoices and reporting.
6. Official email/messaging integrations, added one at a time; payment integrations only when an appropriate provider and safeguards are ready.

External actions must use official APIs, user-granted permissions and explicit approval for sensitive operations. Payment providers process payments; the app must not store raw card details.

## Run the project

```bash
npm install
npx expo start
```

Press `w` for web, or scan the Expo QR code with Expo Go for Android development.

## Build outputs

- Web static export: `npm run build:web`
- Android preview APK: `npm run build:android` or the manual GitHub Actions workflow `.github/workflows/android-apk.yml`; the workflow waits for EAS completion, downloads the APK and uploads it as a 14-day workflow artifact. It requires the `EXPO_TOKEN` GitHub Actions secret.

Android cloud builds use Expo Application Services (EAS) and require an EAS account/login.

## Validation

```bash
npm run typecheck
npm run build:web
```

## Backend deployment

The backend is in `backend/` and runs on Node.js 20+ with no third-party runtime dependencies. A Render blueprint is provided in `render.yaml`. Deploy the service, then set `GOJO_ACCESS_TOKEN`, `AI_API_KEY` and `AI_MODEL` in the hosting dashboard. `AI_BASE_URL` is optional and defaults to the OpenAI API base URL. Never commit real secrets. After deployment, set `GOJO_ACCESS_TOKEN` to a long random secret, and set `AI_API_KEY` plus `AI_MODEL` for a compatible provider. `AI_BASE_URL` is optional and defaults to the OpenAI-compatible API base URL. Never commit real secrets. In the app, save the HTTPS service URL and the matching `GOJO_ACCESS_TOKEN` in the AI Connection screen. `/health` is a public, non-secret readiness check. The authenticated `GET /api/status` endpoint verifies that the app's saved bearer token matches the server token and reports AI readiness; it does not return secrets.

The `/api/chat` endpoint provides AI chat. `/api/plan` returns a structured CEO plan. `/api/execute` generates internal specialist drafts and analyses. It does not verify live facts or execute external actions.

## Current boundaries

Workspace data is stored locally on the device/browser and does not automatically sync. The backend is not deployed by a GitHub commit; hosting setup and provider credentials still require the owner. There are no independent background agents, user accounts, cloud sync, multi-user collaboration, external app integrations or payment processing yet. The current shared bearer-token approach is only suitable as an early single-owner prototype; production use needs individual accounts, per-user authorization, encrypted secret handling, audit logging and abuse controls. The shared bearer token is an MVP connection method, not production-grade per-user authentication.

## App identity

- Expo name: SATORO GOJO
- Expo slug: `satoro-gojo`
- Android application ID: `com.satorogojo.app`
