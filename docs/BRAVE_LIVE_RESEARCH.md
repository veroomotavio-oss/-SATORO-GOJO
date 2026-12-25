# Brave Search live research (autonomous discovery)

Status: code merged-ready; live only after owner adds `BRAVE_API_KEY`.
Without the key everything stays `hypothesis_only` — no fake sources.

## What GOJO does now

1. Autonomous queries: GOJO picks its own rotating market themes
   (`src/brave-research.mjs` `autonomousQueries`) — owner never supplies ideas.
2. `/api/discover` with no context uses those themes, generates 3 zero-capital
   opportunities, then researches each on live Brave (past-month freshness).
3. Evidence scoring 0–100 from live sources only: source count, distinct
   publishers, demand/price signals, zero-capital path. No sources = score 0.
4. Opportunities return ranked, strongest first, `recommended` only with
   real sources. Source links/publisher/excerpt/retrievedAt included.
5. Background refresh: worker job type `discovery` runs max 3 queries/run
   and stores a small summary (links/titles only). Research older than 24h
   is stale (`researchIsStale`).
6. `/health` reports `braveConfigured` (boolean only, never the key).

## Cost / budget guard

- Brave Search plan checked 2026-12-24: $5 per 1,000 requests, $5 free
  credit every month (~1,000 searches), card required by Brave, prepaid
  amount can be set to $0 so nothing is charged past the credit.
- GOJO budget: 3 queries per discovery run; daily worker refresh ≈ 90/month.
  Owner discovery taps are the main usage. 429/quota => research pauses,
  hypothesis only, no retry storm.
- Brave terms restrict storing/caching results: GOJO refreshes research and
  keeps only links/titles in worker summaries.

## Owner steps (one time)

1. Open https://api-dashboard.search.brave.com and create account.
2. Choose Search plan. Set prepaid amount $0 to stay on free credit.
3. Create API key. Never send it in chat.
4. Render → satoro-gojo-backend → Environment → add variable
   `BRAVE_API_KEY` with the key value. Save, Manual Deploy.
5. Optional background refresh: GitHub repo → Settings → Secrets and
   variables → Actions → New repository secret `BRAVE_API_KEY`, and add it
   to the worker workflow env (owner paste; app lacks workflows permission).
6. Verify: open backend `/health` — `braveConfigured: true`. Then run
   Discover in the app; opportunities should show live source links.

Note: old env name `BRAVE_SEARCH_API_KEY` is no longer read. Use
`BRAVE_API_KEY` only.

## Tests

- `backend/brave.test.mjs`: no key, live dedupe/https, 429, empty.
- `src/brave-research.test.mjs`: autonomous queries, scoring, ranking,
  staleness, run summary.
- `backend/server.test.mjs` discovery e2e with mocked Brave endpoint:
  sources attached, key never leaked in response.
- Live Brave call not tested until owner key exists — do not claim verified.
