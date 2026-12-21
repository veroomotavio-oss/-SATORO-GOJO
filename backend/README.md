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
| `GOJO_ACCESS_TOKEN` | Required bearer token for the chat endpoint |
| `AI_API_KEY` | AI provider secret |
| `AI_BASE_URL` | OpenAI-compatible API base URL; defaults to https://api.openai.com/v1 |
| `AI_MODEL` | Model identifier required for chat |
| `ALLOWED_ORIGINS` | Optional comma-separated browser origins allowed by CORS |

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

The endpoint currently provides a secure server-side AI chat bridge. It does not yet execute external tools, create accounts, publish content, or run autonomous agents. Those capabilities need separate integrations, authorization, audit logs and owner approval.

## Deployment

Deploy this folder to a Node.js 20+ host that supports persistent HTTP services. Configure the environment variables in the host dashboard, then use the public HTTPS service URL in the app's AI Connection screen.

This is an initial backend foundation, not a complete production security review. Before public launch, add per-user identity and token management, persistent rate limiting, monitoring, and stricter origin policy.
