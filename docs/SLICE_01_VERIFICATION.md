# Slice 1 — Verification: login / Supabase / Render / AI / Android / web

Date: 2026-12-24. Repo reference: `main` at
`5f1728533fea67b9b2791251c33aec355be690c2` (local clone, read-only).
Live check by coordinator 2026-12-24 08:37 UTC. No secret values are
recorded here. Status rule (owner checklist): **not done until
implemented and verified** — health/config flags are not proof.

## Verified vs incomplete

| Area | Verified (evidence) | Incomplete / unverified |
|---|---|---|
| Render backend | `GET https://satoro-gojo-backend.onrender.com/health` OK at 08:37 UTC; `/health` and `/api/status` exist in `backend/server.mjs`; `render.yaml` health-checks `/health` | Health reports `commit=5f1728533fea67b9b2791251c33aec355be690c2`, exactly current `main`, confirming backend deployment of this checkpoint |
| Render web | `https://satoro-gojo-web.onrender.com` loads the dashboard (coordinator check) | Logged-in web flows (signup/login/AI/discovery) not exercised live |
| AI gateway | Backend reports `aiConfigured=true`, provider `openai`, model `gemini-3.8-flash`; gateway code + retry/timeout handling exist | **Live authenticated AI request unverified** (chat/plan/discover from the app). Provider/model naming looks mismatched (`openai` provider + Gemini-named model; `render.yaml` sets `AI_BASE_URL=https://api.openai.com/v1`, fallback `gemini-3.5-flash-lite`) — owner must confirm base URL + model + key belong to the same provider. Mock tests do not prove live connectivity (issue #23) |
| Login / Supabase auth | `authenticationConfigured=true`; Supabase auth + revision-guarded workspace sync code and migrations exist (`backend/supabase/`, `src/cloud-account.ts`, `src/workspace-merge.mjs`) | **Signup/login/session unverified live.** `cloudConfigured=false` — effective Render cloud config is incomplete, so cloud workspace sync cannot work yet (issue #14). Render env groups are not visible in the direct env list; do not infer config from that list alone |
| Multi-device sync | Revision-guarded saves, stale-write rejection, conflict preservation implemented + unit-tested locally in repo | **Two-client acceptance unverified**: current save, stale-write rejection, offline recovery, conflict preservation, cross-user isolation on live Supabase |
| Discovery research | Optional Brave adapter exists; outputs labelled hypothesis-only without it | No research provider key configured (issue #15). Paid/free key is an owner decision — no paid API without approval. See `docs/SLICE_02_DISCOVERY.md` |
| Android APK | Manual EAS workflow + `docs/ANDROID_RELEASE.md` exist | **No verified APK artifact, no physical-device test** (issue #16). Expo token/project access unconfirmed |
| CI | `docs/PROJECT_STATUS.md`: validation + deployment-smoke workflows passed on `31132fd…` | Backend+web live at `5f17285…` verified by coordinator health/web check; GitHub Actions run status for this checkpoint not separately re-checked in this slice |

## Exact owner actions needed (in order)

1. **Configure Supabase env on Render** (backend service
   `satoro-gojo-backend` → Environment). Set the `sync: false` vars
   declared in `render.yaml` — names only, values from your Supabase
   project settings, never pasted into chat/GitHub:
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   Confirm the migrations in `backend/supabase/` have been applied to
   that project, then redeploy and re-check `/health` until
   `cloudConfigured=true`.
2. **Confirm AI provider config on Render**: `AI_PROVIDER`,
   `AI_BASE_URL`, `AI_MODEL`, and the matching key var
   (`OPENAI_API_KEY` / `GEMINI_API_KEY` / `AI_API_KEY`) must all point
   at one provider. Resolve the `openai` + `gemini-3.8-flash` mismatch
   before testing.
3. **Test signup/login/AI in the app** (web first): create account →
   log out → log in → AI Connection check → one real chat message →
   one discovery run. Record date, account email used, and pass/fail
   per step in `docs/VERIFICATION_LOG.md`. Do not record tokens.
4. **Multi-device sync test**: log in on a second browser/device,
   edit workspace on both, confirm the stale write is rejected and
   the conflict is preserved/recoverable, and a second account cannot
   see the first account's data.
5. **Android APK**: add `EXPO_TOKEN` as a GitHub Actions secret
   (from your Expo account), run the manual Android workflow, download
   the APK artifact, install on your TECNO phone, and test first
   launch, login, live AI reply, cloud save/conflict, offline
   persistence, background/foreground. Record device model, Android
   version, build ID, commit SHA, date, failures.
6. **Research provider decision**: approve or decline a Brave Search
   key (check current free tier first). Until then discovery stays
   hypothesis-only — that is correct behaviour, not a bug.

## What this slice did not do

No GitHub writes/push/PR, no merge/deploy, no spend, no paid APIs, no
secrets read or recorded, no repo code executed. Live figures above
are the coordinator's 08:37 UTC check plus repo docs, not a fresh
probe by this slice.
