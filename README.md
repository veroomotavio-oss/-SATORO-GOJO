# SATORO GOJO

A clean white-and-black business workspace for web and Android, built with Expo and React Native.

## Implemented foundation

- AI-generated, zero-capital-first opportunity proposals. Review and save an option before approving it into a project.
- Optional server-side public-source search for discovery, with source title, publisher, URL, excerpt and retrieval metadata. Without a configured research key, discovery remains clearly labeled as hypothesis-only.
- Project creation, prioritized task queues and task completion tracking.
- Research and business notes.
- GOJO AI chat, structured CEO planning and specialist-role draft generation.
- All app-to-backend requests, including AI Connection health, authenticated status and live provider tests, use a shared bounded 45-second timeout that remains active through response-body JSON reading and returns a clear retry message instead of waiting indefinitely on stalled network requests.
- Customer/lead records, a manual cashbook and an owner approval register.
- Local workspace persistence.
- Backend browser security headers: `nosniff`, frame denial, no-referrer policy and disabled camera/microphone/geolocation permissions on API responses and successful CORS preflight.
- Optional Supabase email/password accounts, owner-scoped cloud workspace sync, and durable cloud history for specialist runs when the Supabase backend and schema are configured.

## Important capability boundaries

- Opportunity discovery generates AI hypotheses and can attach public search-source leads when the optional research provider is configured. Search snippets are not proof of demand, competitor prices or legal compliance; review original sources and verify claims.
- Specialist execution generates internal drafts and analyses. It does not publish websites, send messages, hire people, spend money or operate external accounts.
- The approval register records decisions; approving a record does not itself perform an external action.
- AI chat history remains on the device. Specialist run history is saved locally first and can sync to an owner-scoped Supabase table when the account and backend are configured.
- Cloud account, workspace sync and agent-run history require the Supabase project, database schema and private server environment variables to be configured. Cloud history gracefully falls back to local storage when unavailable.
- Cloud workspace saves use server-enforced revisions; stale device writes are rejected instead of silently overwriting a newer cloud snapshot.
- Workspace writes are routed through the authenticated backend using the server-only Supabase service-role key. Authenticated clients retain owner-scoped reads but do not have direct workspace INSERT/UPDATE or sequence privileges.
- Existing Supabase deployments must apply the tracked migrations in `backend/supabase/migrations/` after the base schema. The live SATORO GOJO project has migrations `20261224061318_revoke_direct_workspace_client_writes` and `20261224061817_add_revision_guarded_workspace_rpc` applied and verified.
- A GitHub commit does not deploy the backend to Render or create an Android APK.

## Opportunity research

See `docs/MARKET_RESEARCH.md` for optional Brave Search configuration, source attribution, safety boundaries and validation. The provider key belongs only in the backend environment. Provider usage may incur charges; hypothesis-only discovery remains available without it.

## Cloud workspace rollout note

The revision-guarded sync implementation and both required Supabase migrations are deployed to the live SATORO GOJO project. Other installations must apply the tracked migrations in `backend/supabase/migrations/` and deploy the matching backend and app together. Stale writes, same-record edits and note delete-versus-edit conflicts pause cloud sync instead of silently overwriting either copy. The Operations screen provides an owner-confirmed choice to keep the device copy or use the cloud copy; both snapshots are archived locally before replacement. Note deletions are synchronized with tombstones so an older cloud copy cannot silently restore a deleted note. Automatic field-level merging is not implemented. Do not uninstall the app or clear local app data while a conflict is unresolved.

## Free-first approach

The app can store and organize workspace data without a paid AI provider. Live AI requests require a provider API key and may incur provider charges; a ChatGPT subscription does not include API usage. Keep provider keys and the Supabase service-role key on the backend host, never in the app or GitHub.

## Run the project

```bash
npm install
npx expo start
```

Press `w` for web, or scan the Expo QR code with Expo Go for Android development.

## Build outputs

- Web static export: `npm run build:web`
- Android preview APK: `npm run build:android`
- Manual GitHub Actions workflow: builds, downloads, validates and uploads `satoro-gojo-preview-apk` when `EXPO_TOKEN` and Expo project access are configured. See `docs/ANDROID_RELEASE.md`.

Android cloud builds use Expo Application Services (EAS) and require a configured EAS project and account.

## Deployment verification

The `.github/workflows/deployment-smoke.yml` workflow runs after pushes to `main` and can also be started manually. It verifies that the public backend and web root report the exact commit being released, and checks required AI/auth configuration. Cloud sync is optional and is reported separately; if the Supabase environment variables are absent, the app remains in local-storage mode. This is a public availability check only; authenticated account, live AI-provider and multi-device cloud tests still require separate acceptance testing.

## Validation

```bash
npm run typecheck
npm run test:backend
npm run build:web
```

GitHub Actions runs these checks on pushes and pull requests to `main`.

## Backend deployment

The backend is in `backend/` and runs on Node.js 20+ with no third-party runtime dependencies. A Render blueprint is provided in `render.yaml`.

Configure `GOJO_ACCESS_TOKEN`, `AI_PROVIDER`, the matching provider key and `AI_MODEL` in the Render dashboard. For optional source-backed discovery, configure `BRAVE_SEARCH_API_KEY` on the backend only. For cloud accounts and sync, also configure `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, and run `backend/supabase/schema.sql` in the Supabase SQL editor followed by any tracked migrations not yet applied. Never commit real secrets.

In the app, save the HTTPS backend URL and matching access token in AI Connection. The public `/health` route reports non-secret configuration status; the authenticated `/api/status` route verifies the saved backend token. Use the app's live AI provider test to verify actual provider connectivity.

## Main backend endpoints

- `POST /api/chat`: AI chat.
- `POST /api/discover`: three structured business proposals with optional public-source leads; search results are not verified demand.
- `POST /api/plan`: structured CEO plan with specialist workstreams.
- `POST /api/execute`: internal specialist drafts and analyses only.
- `POST /api/account/signup`, `/api/account/login` and `/api/account/refresh`: Supabase-backed account sessions.
- `GET /api/workspace` and `POST /api/workspace`: user-scoped cloud workspace sync.
- `GET /api/runs` and `POST /api/runs`: authenticated, owner-scoped specialist run history.

## Production work still required

Before public or multi-user launch, complete live deployment verification, a security review, persistent rate limiting, monitoring, backup/restore testing, account recovery review and stricter origin policy. Add official third-party integrations individually, with scoped permissions, audit logs and explicit owner approval for external communication, spending, account changes and irreversible actions. Do not store raw payment-card details.

## App identity

- Expo name: SATORO GOJO
- Expo slug: `satoro-gojo`
- Android application ID: `com.satorogojo.app`
