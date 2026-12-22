# SATORO GOJO

A black-and-purple business workspace for web and Android, built with Expo and React Native.

## Current foundation

- Capture business opportunities with a target audience, customer problem and proposed solution.
- Approve an opportunity to create a project and starter validation tasks.
- Create projects and assign prioritized tasks.
- Track open and completed work.
- Save and organize research, customer insights, decisions, finance and marketing notes.
- Local persistence through AsyncStorage.
- **GOJO AI Agent:** secured backend chat bridge, CEO goal planner, specialist workstream plans, risk/approval lists, and task queue handoff. The planner proposes work; it does not claim that specialist agents have executed it.

## Free-first AI-agent roadmap

The app now includes a provider-neutral server bridge and CEO planning endpoint. The backend must still be deployed and configured with a provider key/model before live AI requests work. We will keep the architecture free-first; AI provider usage may have a cost, and ChatGPT subscriptions do not include API usage.

Planned stages:
1. **Foundation added:** server-side AI gateway, protected chat endpoint, CEO planning endpoint, app connection screen and specialist workstream planning.
2. **Execution foundation added:** specialist roles generate internal drafts and analyses from an approved plan; the app saves up to 20 recent run outputs locally.
3. **Deployment verification pending:** configure server secrets and verify live chat, planning and execution end to end.
4. **Cloud specialist history added:** owner-scoped Supabase run storage, authenticated read/write endpoints, safe retry handling, and local-to-cloud history sync. Apply `backend/supabase/schema.sql` in the Supabase SQL Editor to create or upgrade the required table. This stores completed internal drafts; it does not run agents in the background.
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
- Android preview APK: `npm run build:android`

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

Workspace data is stored locally on the device/browser and does not automatically sync. Specialist run history can sync to Supabase for signed-in accounts after the SQL schema is applied and the Supabase server secrets are configured. The backend is not deployed by a GitHub commit; hosting setup and provider credentials still require the owner. There are no independent background agents, scheduled execution, cross-device task assignment, multi-user collaboration, external app integrations or payment processing yet. Cloud specialist run history is separate from full workspace sync. The current shared bearer-token approach is only suitable as an early single-owner prototype; production use needs individual accounts, per-user authorization, encrypted secret handling, audit logging and abuse controls. The shared bearer token is an MVP connection method, not production-grade per-user authentication.

## App identity

- Expo name: SATORO GOJO
- Expo slug: `satoro-gojo`
- Android application ID: `com.satorogojo.app`
