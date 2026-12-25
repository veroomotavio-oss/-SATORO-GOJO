// SATORO GOJO — Brave Search live-research transport.
//
// Env: BRAVE_API_KEY only. No key => hypothesis_only, never fake sources.
// Brave Search plan (checked 2026-12-24): $5 per 1,000 requests with $5
// free credit/month (~1,000 searches), card required by Brave, prepaid $0
// cap possible. Terms restrict storing/caching results: callers refresh
// research instead of persisting raw excerpts long-term.

export const BRAVE_ENDPOINT = 'https://api.search.brave.com/res/v1/web/search';

export function braveConfigured(env = process.env) {
  return Boolean((env.BRAVE_API_KEY || '').trim());
}

function cleanText(value, max) {
  return typeof value === 'string'
    ? value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
    : '';
}

async function readBounded(response, maxBytes = 300_000) {
  if (!response.body) return '';
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) {
      try { await response.body.cancel(); } catch {}
      throw new Error('response_too_large');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

/**
 * One Brave web search. Returns evidence-shaped result; never throws for
 * provider problems and never invents sources.
 * status: sources_found | no_sources | not_configured | unavailable
 */
export async function searchBrave(query, {
  env = process.env,
  fetchImpl = fetch,
  country = 'ALL',
  count = 5,
  endpoint = BRAVE_ENDPOINT,
  timeoutMs = 8_000,
  now = () => new Date().toISOString(),
} = {}) {
  const retrievedAt = now();
  const cleanQuery = String(query || '').trim().slice(0, 600);
  const apiKey = (env.BRAVE_API_KEY || '').trim();
  if (!apiKey) {
    return {
      status: 'not_configured', provider: null, evidenceLevel: 'hypothesis_only',
      retrievedAt, query: cleanQuery, sources: [],
      note: 'BRAVE_API_KEY is not set. Live research is off; this remains an AI-generated hypothesis.',
    };
  }
  if (!cleanQuery) {
    return { status: 'no_sources', provider: 'Brave Search', evidenceLevel: 'hypothesis_only', retrievedAt, query: cleanQuery, sources: [], note: 'Empty research query.' };
  }
  // Test-only localhost override so server e2e tests never call live Brave.
  const testEndpoint = env.NODE_ENV === 'test' && env.BRAVE_TEST_ENDPOINT ? env.BRAVE_TEST_ENDPOINT : endpoint;
  let url;
  try { url = new URL(testEndpoint); } catch {
    return { status: 'unavailable', provider: 'Brave Search', evidenceLevel: 'hypothesis_only', retrievedAt, query: cleanQuery, sources: [], note: 'Research endpoint is invalid.' };
  }
  const localTest = env.NODE_ENV === 'test' && ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (url.protocol !== 'https:' && !localTest) {
    return { status: 'unavailable', provider: 'Brave Search', evidenceLevel: 'hypothesis_only', retrievedAt, query: cleanQuery, sources: [], note: 'Research endpoint must use HTTPS.' };
  }
  url.searchParams.set('q', cleanQuery);
  url.searchParams.set('count', String(Math.min(10, Math.max(1, count))));
  url.searchParams.set('country', /^[A-Z]{2}$/.test(country) ? country : 'ALL');
  url.searchParams.set('search_lang', 'en');
  url.searchParams.set('safesearch', 'moderate');
  url.searchParams.set('text_decorations', 'false');
  url.searchParams.set('freshness', 'pm'); // past month: current demand/trends
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json', 'x-subscription-token': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const raw = await readBounded(response);
    if (!response.ok) {
      return {
        status: 'unavailable', provider: 'Brave Search', evidenceLevel: 'hypothesis_only',
        retrievedAt, query: cleanQuery, sources: [],
        note: response.status === 429
          ? 'Brave rate limit or monthly credit reached. Research paused; hypothesis only.'
          : `Brave did not return results (HTTP ${response.status}). Unverified hypothesis.`,
      };
    }
    const payload = JSON.parse(raw || '{}');
    const results = Array.isArray(payload?.web?.results) ? payload.web.results.slice(0, 10) : [];
    const seen = new Set();
    const sources = [];
    for (const result of results) {
      if (!result || typeof result.title !== 'string' || typeof result.url !== 'string') continue;
      let sourceUrl;
      try { sourceUrl = new URL(result.url); } catch { continue; }
      if (sourceUrl.protocol !== 'https:' || sourceUrl.username || sourceUrl.password || sourceUrl.href.length > 2048) continue;
      if (seen.has(sourceUrl.href)) continue;
      seen.add(sourceUrl.href);
      sources.push({
        title: cleanText(result.title, 240),
        url: sourceUrl.href,
        publisher: sourceUrl.hostname.replace(/^www\./, '').slice(0, 160),
        excerpt: cleanText(result.description, 700),
        pageAge: typeof result.page_age === 'string' ? result.page_age.slice(0, 100) : null,
        retrievedAt,
      });
      if (sources.length >= count) break;
    }
    return {
      status: sources.length ? 'sources_found' : 'no_sources',
      provider: 'Brave Search',
      evidenceLevel: sources.length ? 'live_sources' : 'hypothesis_only',
      retrievedAt, query: cleanQuery, sources,
      note: sources.length
        ? 'Live Brave sources are evidence leads for review, not proof of demand or profit.'
        : 'No usable live sources returned. Treat as unverified hypothesis.',
    };
  } catch (error) {
    const timeout = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return {
      status: 'unavailable', provider: 'Brave Search', evidenceLevel: 'hypothesis_only',
      retrievedAt, query: cleanQuery, sources: [],
      note: timeout ? 'Brave timed out. Unverified hypothesis.' : 'Brave could not be reached or returned invalid data. Unverified hypothesis.',
    };
  }
}
