# SATORO GOJO backend

A small Node.js 20+ HTTP server for the SATORO GOJO app. It uses Node's built-in modules and has no third-party runtime dependencies.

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
| `GOJO_ACCESS_TOKEN` | Required bearer token for all AI endpoints |
| `AI_PROVIDER` | `openai` or `gemini`; defaults to `openai` |
| `AI_API_KEY` | API key for the selected primary provider |
| `AI_BASE_URL` | OpenAI-compatible API base URL; defaults to https://api.openai.com/v1 (used by the OpenAI adapter) |
| `AI_MODEL` | Model identifier required for chat |
| `AI_FALLBACK_MODEL` | Optional Gemini fallback model when the primary OpenAI-compatible provider returns a retryable failure; defaults to `gemini-3.5-flash-lite` |
| `ALLOWED_ORIGINS` | Optional comma-separated browser origins allowed by CORS |\n| `SUPABASE_URL` | Supabase project URL for cloud accounts and workspace storage |\n| `SUPABASE_ANON_KEY` | Supabase publishable/anon key used for email-password authentication and user-token validation |\n| `SUPABASE_SERVICE_ROLE_KEY` | Private server-only key used by the backend to store user-scoped workspace records; never put it in the app or GitHub |

Generate a strong random access token for `GOJO_ACCESS_TOKEN`. Do not commit real secrets to GitHub or put them in the app.

## Endpoints

### GET /health

Returns service status and whether authentication and AI provider configuration are present. It does not reveal secret values.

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

Requires the same bearer token. Accepts `{ "goal": "..." }` and returns a structured CEO plan with specialist workstreams, risks and approval requirements.

### POST /api/execute

Requires the same bearer token. Accepts `{ "goal": "...", "workstreams": [...] }` and asks the specialist roles to produce internal drafts and analyses. Results are generated deliverables, not verified live research or external actions. This endpoint does not browse the web, send messages, publish content, spend money, or change accounts. Generated run history is saved locally by the app on that device; it is not synced to the backend or other devices.

All external actions still require official integrations, user-granted permissions, audit logs and explicit owner approval.

## Deployment

Deploy this folder to a Node.js 20+ host that supports persistent HTTP services. Configure the environment variables in the host dashboard, then use the public HTTPS service URL in the app's AI Connection screen.

This is an initial backend foundation, not a complete production security review. Before public launch, add persistent rate limiting, monitoring, backup/restore drills, account recovery review and stricter origin policy.
