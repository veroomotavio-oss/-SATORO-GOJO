# SATORO GOJO — opportunity research

## What discovery does

GOJO first generates three zero-capital-first business hypotheses. When a server-side Brave Search API key is configured, the backend performs one bounded web search for each proposed option and attaches up to five source leads.

Each source records:
- Page title and URL
- Publisher hostname
- Search-provider excerpt
- Provider-supplied page-age label, when available
- Server retrieval timestamp

The app labels source coverage separately from hypotheses. A search result is a lead for the owner to inspect; it is not proof of customer demand, market size, pricing, legal compliance or likely income. GOJO does not fetch arbitrary result URLs or treat snippets as verified facts. Owners must review original sources and verify local requirements before acting.

## Configuration

Set `BRAVE_SEARCH_API_KEY` as a private environment variable on the backend host only. Never put it in the app, a client bundle, GitHub, logs or a public document.

The integration uses Brave Search's documented web-search endpoint and the `X-Subscription-Token` request header. Provider plans and usage limits can change; check the provider's current pricing and quota before enabling it. This integration is optional and may incur provider charges.

If the key is missing, discovery still works in hypothesis-only mode and explicitly returns `researchStatus: not_configured`. If the provider is unavailable, returns no usable results, or reaches a quota/rate limit, the option remains labeled as an unverified hypothesis. The app never fabricates source links.

## Safety and technical limits

- Search is server-side; the provider key is never sent to the app.
- Three bounded searches are made per discovery run, one per opportunity, with a five-result cap per query.
- Requests have an eight-second timeout and a 300 KB response-size cap.
- Only HTTPS result URLs without embedded credentials are retained.
- Search excerpts and titles are stripped of HTML before being returned.
- The model is instructed to avoid regulated and age-restricted business categories; a backend guard rejects unsupported categories before any external search is performed.
- Search results may be incomplete, stale, promotional or contradictory. Contradiction analysis and independent page-level verification are not provided by this adapter.
- No business is created, published or contacted automatically. The owner must select and approve an opportunity first.

## Validation

Backend tests cover hypothesis-only behavior when no key is configured, source metadata attribution, Qatar country targeting when the context names Qatar, source URL filtering, provider-key secrecy and the absence of fabricated sources.
