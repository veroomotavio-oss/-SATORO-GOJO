# SATORO GOJO backend

A Node.js 20+ HTTP server for the SATORO GOJO app. It uses Node's built-in modules and has no third-party runtime dependencies.

## Response security headers

Every JSON response and successful CORS preflight includes baseline browser hardening headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a restrictive `Permissions-Policy` disabling camera, microphone and geolocation. These headers are defense-in-depth and do not replace a full application security review.

## Run locally

```bash
node backend/server.mjs
```

The server listens on port 3000 by default. Check it with:

```bash
curl http://localhost:3000/health
```

## Server environment variables

Set these on the server/hosting provider, never inside the Android app:

| Variable | Purpose |
| --- | --- |
| `PORT` | Hosting port; defaults to 3000 |
| `HOST` | Bind address; defaults to 0.0.0.0 |
| `GOJO_ACCESS_TOKEN` | Required bearer token for app-to-backend requests |
| `AI_PROVIDER` | `openai` or `gemini`; defaults to `openai`. Selects the active provider. |
| `AI_API_KEY` | Legacy single-key setting for the selected primary provider; prefer provider-specific keys below |
| `OPENAI_API_KEY` | Private OpenAI API key. Used when `AI_PROVIDER=openai`. |
| `GEMINI_API_KEY` | Private Google Gemini API key. Used when `AI_PROVIDER=gemini`. |
| `AI_BASE_URL` | OpenAI-compatible API base URL; defaults to https://api.openai.com/v1 |
| `GEMINI_BASE_URL` | Gemini API base URL; defaults to https://generativelanguage.googleapis.com/v1beta |
| `AI_MODEL` | Model identifier required for AI requests; use a model supported by the selected provider |
| `AI_FALLBACK_MODEL` | Optional Gemini fallback model |
| `ALLOWED_ORIGINS` | Required comma-separated exact HTTPS origins for browser access. Unlisted browser origins (and all browser origins when unset) are rejected; native app requests without an Origin header continue to work. Never use `*`. |
| `SUPABASE_URL` | Supabase project URL for cloud accounts and workspace storage |
| `SUPABASE_ANON_KEY` | Supabase publishable/anon key used for email-password authentication and user-token validation |
| `SUPABASE_SERVICE_ROLE_KEY` | Private server-only key used by the backend for user-scoped workspace records and specialist run history; never put it in the app or GitHub |

Never commit real secrets to GitHub or put provider keys or the Supabase service-role key in the Android app.

## Cloud accounts and workspace sync

1. Create a Supabase project.
2. Open the Supabase SQL Editor and run `backend/supabase/schema.sql`.
3. In the backend host's private environment settings, set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
4. Enable email/password authentication in Supabase Auth and configure email confirmation.
5. In the app, configure and test the backend under AI Connection, then open Account & Sync to create an account or sign in.

OpenAI and Gemini are both supported by the backend. Set `AI_PROVIDER` to choose which one handles chat, planning and specialist execution. Put its API key in `OPENAI_API_KEY` or `GEMINI_API_KEY`; keys stay on the backend host. `AI_API_KEY` remains supported for compatibility with an older single-provider deployment. The app's AI Connection screen can run a live provider request, not just check whether variables are present.

The app stores its Supabase access and refresh tokens in encrypted native secure storage on Android (with browser storage used only for web builds), refreshes expired sessions during cloud sync, and sends the access token to the backend. The backend validates that token with Supabase Auth and uses the verified user ID for workspace reads and writes. The service-role key is only used server-side. Workspace rows also have row-level security policies as a database safeguard.

Projects, tasks, opportunities, notes, customer records, cashbook entries and approval records sync as one JSON workspace document. Specialist run history is saved locally first and can sync to the authenticated owner's gojo_agent_runs table after sign-in and schema setup. AI chat history remains device-local. If cloud history is unavailable, local run history remains available. Signing out stops cloud sync but leaves the existing local workspace on the device.

If the server is not configured with all three Supabase variables, account and cloud-workspace endpoints return a clear setup error. The cloud setup cannot become live until the Supabase project and server secrets are configured.

## Endpoints

### GET /health

Returns service status and whether authentication, AI and cloud database configuration are present. It does not reveal secret values.

### POST /api/account/signup and /api/account/login

Create an email/password account or sign in through Supabase Auth. The app sends requests through the authenticated GOJO backend; Supabase credentials remain server-side.

### POST /api/ai/test

Sends a small live request to the configured OpenAI or Gemini model. Returns the provider and model on success; never returns the API key. Use the AI Connection screen's **TEST LIVE AI PROVIDER** action.

### POST /api/account/refresh

Refreshes an expired Supabase account session using the refresh token.

### GET /api/workspace and POST /api/workspace

Require the backend bearer token and a valid Supabase user access token in the `x-gojo-user-token` header. Reads and writes are scoped to the verified Supabase user ID. Workspace payloads are limited to 1 MB.

### GET /api/runs and POST /api/runs

Require the backend bearer token and a valid Supabase user access token in the x-gojo-user-token header. The backend verifies the token with Supabase Auth and scopes run-history reads and writes to that authenticated user. Run history is limited to the latest 20 records. Apply backend/supabase/schema.sql before enabling this feature.

### POST /api/chat

Requires `Authorization: Bearer <GOJO_ACCESS_TOKEN>`.

Request:

```json
{
  "message": "Help me plan a small online business",
  "history": [
    { "role": "user", "content": "I want to start a business" },
    { "role": "assistant", "content": "Let's compare a few options." }
  ]
}
```

Response:

```json
{ "reply": "…", "model": "configured-model" }
```

### POST /api/plan

Accepts `{ "goal": "..." }` and returns a structured CEO plan with specialist workstreams, risks and approval requirements.

### POST /api/execute

Accepts `{ "goal": "...", "workstreams": [...] }` and asks specialist roles to produce internal drafts and analyses. Results are generated deliverables, not verified live research or external actions. This endpoint does not browse, send messages, publish content, spend money or change external accounts.

All external actions still require official integrations, user-granted permissions, audit logs and explicit owner approval.

## Deployment

Deploy this folder to a Node.js 20+ host that supports persistent HTTP services. Configure the environment variables in the host dashboard, then use the public HTTPS service URL in the app's AI Connection screen. For web builds, set `ALLOWED_ORIGINS` to the exact HTTPS origin(s) of the deployed web app, comma-separated. Browser requests are denied unless their origin is explicitly listed.

This is an initial backend foundation, not a complete production security review. Before public launch, add persistent rate limiting, monitoring, backup/restore drills, account recovery review and stricter origin policy.
