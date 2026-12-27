# Free search fallback (no card, no API key)

Status: implemented 2026-12-27 at owner direction ("Build free search
fallback"). Owner has no money/card yet and Brave requires a card even for
its free credit, so discovery research must not depend on Brave.
Money spent: 0. Status remains NOT DONE until deployed and live-verified.

## How research works now

1. `BRAVE_API_KEY` set → Brave Search first (past-month web results,
   evidence can reach `live_sources`). See `docs/BRAVE_LIVE_RESEARCH.md`.
2. No key (or Brave returns no usable sources) → free fallback in
   `backend/free-search.mjs`, labelled `mode: 'free_fallback'` everywhere:
   - GDELT DOC 2.0 news API first: free, keyless, commercial use allowed
     with citation to the GDELT Project (https://www.gdeltproject.org/).
     Past-month English news, title/URL/domain/date only, no article body.
     Serialized in-process to respect GDELT's 1-request-per-5-seconds
     guidance; shared service may still throttle (429), no SLA.
   - Wikimedia (English Wikipedia) second: free, keyless, descriptive
     User-Agent sent. Encyclopedic context only, relevance-filtered
     (page must mention at least two query terms).
3. No usable source from either → `hypothesis_only`, score 0, nothing
   invented. Fallback evidence is capped at score 49 / `weak_sources` in
   `src/brave-research.mjs`; it can never masquerade as Brave-grade
   `live_sources`.
4. `/api/discover` returns `researchMode` (`brave` or `free_fallback`) and
   each opportunity's `research.mode/provider/note/attribution`.
   `/health` and `/api/status` report `braveConfigured`, `researchMode`,
   `freeFallbackAvailable`, and names-only `paymentsConfigured` booleans
   (never values).
5. Worker `discovery` job uses the same path, max 3 queries/run.

## Honest limits

- GDELT is news headlines, not web search: no prices, no competitor pages,
  no local business listings. Wikipedia is background, not demand proof.
- DuckDuckGo Instant Answer was rejected: non-commercial terms and empty
  answers for ordinary business queries.
- Fallback sources are evidence leads for owner review only. They do not
  prove demand, prices, income, or legal compliance.

## Owner steps

Sir, none for the fallback: no card, no key, no signup. After this merges,
deploy the backend on Render (Manual Deploy → Deploy latest commit), then
`/health` should show `researchMode: 'free_fallback'` and
`freeFallbackAvailable: true` until a Brave key is added later, after
first client money. Render auto-deploy is not verified; assume manual.

## Tests

- `backend/free-search.test.mjs`: GDELT dedupe/https, 429 → Wikimedia
  relevance filter, no sources, providers down, test-env offline guard,
  Brave-first vs fallback selection, no key leakage.
- `src/brave-research.test.mjs`: fallback score cap and summary mode.
- Live smoke 2026-12-27: GDELT returned HTTP 429 (throttled) from the
  build environment; Wikimedia returned HTTP 200 with real pages, most
  filtered out as irrelevant for a long business query. That is exactly
  why fallback evidence stays weak/hypothesis when sources do not match.
