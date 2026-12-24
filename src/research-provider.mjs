// Research provider adapter — gated (free / code-only slice).
//
// One adapter spec (Brave Search, matching the existing backend call in
// backend/server.mjs and docs/MARKET_RESEARCH.md) behind a hard gate:
//   * No API key configured  => status 'hypothesis_only', no network
//     call is made, no sources are invented. This is the default state
//     and stays correct until the owner approves a key (provider usage
//     may incur charges — never enable spend silently).
//   * Key configured         => bounded server-side search, sources
//     normalised to the discovery-evidence shape. Snippets are leads,
//     not facts: facts vs assumptions separation is delegated to
//     discovery-evidence.separateFactsAndAssumptions(), which only
//     promotes a claim to "fact" when it cites an attached valid source.
// The key is accepted only as a server-side injection (value or getter),
// is sent only in the provider auth header, and is never returned,
// logged, or embedded in results/errors. Never import a configured
// adapter into the client bundle; the app talks to the backend.

import { separateFactsAndAssumptions, isValidSource } from './discovery-evidence.mjs';

export const BRAVE_ADAPTER_SPEC = Object.freeze({
  id: 'brave_search',
  provider: 'Brave Search',
  endpoint: 'https://api.search.brave.com/res/v1/web/search',
  method: 'GET',
  authHeader: 'X-Subscription-Token', // header NAME only; value stays server-side
  envVarName: 'BRAVE_SEARCH_API_KEY', // name only; never a value in code/docs
  serverSideOnly: true,
  mayIncurCharges: true,
  ownerApprovalRequiredToEnable: true,
  limits: Object.freeze({
    maxResultsPerQuery: 5,
    maxQueryChars: 600,
    timeoutMs: 8_000,
    maxResponseBytes: 300_000,
  }),
  params: Object.freeze({
    count: '1..5', country: 'ISO 3166-1 alpha-2 or ALL',
    search_lang: 'en', safesearch: 'moderate', text_decorations: 'false',
  }),
  resultPath: 'web.results[]',
  sourceFields: Object.freeze(['title', 'url', 'publisher', 'excerpt', 'pageAge', 'retrievedAt']),
  honesty: 'Search snippets are leads for original-page review, not proof of demand, pricing, income or legal compliance.',
});

const stripHtml = (v) => (typeof v === 'string'
  ? v.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
  : '');

/** Canonical URL for dedupe: https only, no credentials, tracking stripped. */
export function canonicalSourceUrl(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (url.href.length > 2048) return null;
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$|ref$)/i.test(key)) url.searchParams.delete(key);
  }
  url.hostname = url.hostname.toLowerCase();
  return url.href;
}

/**
 * Normalise a Brave web-search payload into discovery-evidence sources:
 * https-only, HTML stripped, length-capped, deduped by canonical URL.
 * Malformed entries are dropped, never repaired into fake sources.
 */
export function normaliseBraveResults(payload, {
  retrievedAt = new Date().toISOString(),
  maxResults = BRAVE_ADAPTER_SPEC.limits.maxResultsPerQuery,
} = {}) {
  const results = Array.isArray(payload?.web?.results) ? payload.web.results : [];
  const cap = Math.max(0, Math.min(maxResults, BRAVE_ADAPTER_SPEC.limits.maxResultsPerQuery));
  const seen = new Set();
  const sources = [];
  for (const result of results) {
    if (sources.length >= cap) break;
    if (!result || typeof result.title !== 'string' || typeof result.url !== 'string') continue;
    const url = canonicalSourceUrl(result.url);
    const title = stripHtml(result.title).slice(0, 240);
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const source = {
      title,
      url,
      publisher: new URL(url).hostname.replace(/^www\./, '').slice(0, 160),
      excerpt: stripHtml(result.description).slice(0, 700),
      pageAge: typeof result.page_age === 'string' ? result.page_age.slice(0, 100) : null,
      retrievedAt,
    };
    if (isValidSource(source)) sources.push(source);
  }
  return sources;
}

function hypothesisOnly({ query, retrievedAt, researchStatus, note }) {
  return {
    status: 'hypothesis_only',
    researchStatus, // 'not_configured' | 'unavailable' | 'no_sources' (discovery-evidence labels)
    provider: researchStatus === 'not_configured' ? null : BRAVE_ADAPTER_SPEC.provider,
    query, retrievedAt, sources: [],
    facts: [],
    assumptions: [{
      text: `Any claim about "${query}" is an unverified hypothesis until sources are attached and reviewed on the original pages.`,
      reason: note,
    }],
    note,
  };
}

/**
 * Build the gated adapter. `apiKey`/`getApiKey` are server-side only;
 * omit both (the default) for hypothesis-only mode. `fetchImpl` is
 * injectable for tests; without it a configured adapter reports
 * unavailable rather than guessing. `allowInsecureLocalEndpoint` exists
 * solely for local test servers and must never be set in production.
 */
export function createResearchProvider({
  apiKey = null,
  getApiKey = null,
  fetchImpl = null,
  endpoint = BRAVE_ADAPTER_SPEC.endpoint,
  timeoutMs = BRAVE_ADAPTER_SPEC.limits.timeoutMs,
  allowInsecureLocalEndpoint = false,
} = {}) {
  const resolveKey = async () => {
    const key = typeof getApiKey === 'function' ? await getApiKey() : apiKey;
    return typeof key === 'string' && key.trim().length > 0 ? key : null;
  };

  return {
    spec: BRAVE_ADAPTER_SPEC,
    /** Configured-ness only — the key value is never exposed. */
    async status() {
      const configured = (await resolveKey()) !== null;
      return {
        provider: BRAVE_ADAPTER_SPEC.provider,
        configured,
        mode: configured ? 'live_search' : 'hypothesis_only',
        serverSideOnly: true,
        mayIncurCharges: BRAVE_ADAPTER_SPEC.mayIncurCharges,
      };
    },

    async search(query, { country = 'ALL', claims = [], now } = {}) {
      const retrievedAt = new Date(now ?? Date.now()).toISOString();
      const cleanQuery = typeof query === 'string'
        ? query.trim().slice(0, BRAVE_ADAPTER_SPEC.limits.maxQueryChars)
        : '';
      if (!cleanQuery) {
        return hypothesisOnly({
          query: cleanQuery, retrievedAt, researchStatus: 'no_sources',
          note: 'Empty research query; nothing was searched and the opportunity remains a hypothesis.',
        });
      }
      const key = await resolveKey();
      if (!key) {
        // The gate: no key => no fetch, no fabricated sources, ever.
        return hypothesisOnly({
          query: cleanQuery, retrievedAt, researchStatus: 'not_configured',
          note: 'Live source search is not configured (no provider key). This opportunity remains an unverified hypothesis; enabling a key needs owner approval as usage may incur charges.',
        });
      }
      if (typeof fetchImpl !== 'function') {
        return hypothesisOnly({
          query: cleanQuery, retrievedAt, researchStatus: 'unavailable',
          note: 'Research provider is configured but no fetch implementation is available server-side; hypothesis only.',
        });
      }
      let url;
      try { url = new URL(endpoint); } catch {
        return hypothesisOnly({
          query: cleanQuery, retrievedAt, researchStatus: 'unavailable',
          note: 'The research provider endpoint is invalid; hypothesis only.',
        });
      }
      const localTest = allowInsecureLocalEndpoint
        && ['127.0.0.1', 'localhost'].includes(url.hostname);
      if (url.protocol !== 'https:' && !localTest) {
        return hypothesisOnly({
          query: cleanQuery, retrievedAt, researchStatus: 'unavailable',
          note: 'The research provider endpoint must use HTTPS; hypothesis only.',
        });
      }
      url.searchParams.set('q', cleanQuery);
      url.searchParams.set('count', String(BRAVE_ADAPTER_SPEC.limits.maxResultsPerQuery));
      url.searchParams.set('country', /^[A-Z]{2}$/.test(country) ? country : 'ALL');
      url.searchParams.set('search_lang', 'en');
      url.searchParams.set('safesearch', 'moderate');
      url.searchParams.set('text_decorations', 'false');

      let payload;
      try {
        const response = await fetchImpl(url, {
          method: BRAVE_ADAPTER_SPEC.method,
          headers: { accept: 'application/json', [BRAVE_ADAPTER_SPEC.authHeader.toLowerCase()]: key },
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(timeoutMs) : undefined,
        });
        if (!response?.ok) {
          return hypothesisOnly({
            query: cleanQuery, retrievedAt, researchStatus: 'unavailable',
            note: response?.status === 429
              ? 'The research provider rate limit or quota was reached; hypothesis only.'
              : `The research provider did not return results (HTTP ${response?.status ?? 'unknown'}); hypothesis only.`,
          });
        }
        const raw = typeof response.text === 'function' ? await response.text() : '';
        if (typeof raw === 'string' && raw.length > BRAVE_ADAPTER_SPEC.limits.maxResponseBytes) {
          return hypothesisOnly({
            query: cleanQuery, retrievedAt, researchStatus: 'unavailable',
            note: 'The research provider response exceeded the allowed size; hypothesis only.',
          });
        }
        payload = typeof raw === 'string' && raw ? JSON.parse(raw) : await response.json?.();
      } catch {
        // Deliberately no error detail: it could echo request/headers.
        return hypothesisOnly({
          query: cleanQuery, retrievedAt, researchStatus: 'unavailable',
          note: 'The research provider could not be reached or returned invalid data; hypothesis only.',
        });
      }

      const sources = normaliseBraveResults(payload, { retrievedAt });
      if (sources.length === 0) {
        return hypothesisOnly({
          query: cleanQuery, retrievedAt, researchStatus: 'no_sources',
          note: 'No usable public sources were returned. Treat this opportunity as an unverified hypothesis.',
        });
      }
      const { verifiedFacts, assumptions } = separateFactsAndAssumptions({
        claims, research: { sources },
      });
      return {
        status: 'sources_found',
        researchStatus: 'sources_found',
        provider: BRAVE_ADAPTER_SPEC.provider,
        query: cleanQuery, retrievedAt, sources,
        // Snippets never auto-become facts: only claims citing an
        // attached source are facts, and still need original-page review.
        facts: verifiedFacts,
        assumptions,
        note: 'Search results are leads for review, not proof of demand or independent verification.',
      };
    },
  };
}
