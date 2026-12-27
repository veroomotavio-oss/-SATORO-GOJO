// SATORO GOJO — free, no-card, no-API-key research fallback.
//
// Used when BRAVE_API_KEY is absent (owner has no money/card yet; Brave
// requires a card even for its free credit). Brave stays first choice when
// a key exists — see searchResearch below.
//
// Providers (checked 2026-12-27):
// 1. GDELT DOC 2.0 API — free, keyless, commercial use allowed with citation
//    to the GDELT Project (https://www.gdeltproject.org/). Global news,
//    rolling ~3-month window, article title/URL/domain/date only (no body).
//    Rate guidance: at most 1 request every 5 seconds; shared service can
//    throttle (429) under load, no SLA.
// 2. Wikimedia (English Wikipedia Action API) — free, keyless read access;
//    descriptive User-Agent required, ~200 req/min for compliant agents.
//    Encyclopedic context only, NOT current demand/price evidence.
//
// Honest limits: fallback sources are real linked sources, never invented,
// but they are weaker than Brave web search. Results are labelled
// mode:'free_fallback' and evidence is capped at weak_sources in
// src/brave-research.mjs. No usable source => hypothesis_only.

import { searchBrave, braveConfigured } from './brave.mjs';

export const GDELT_ENDPOINT = 'https://api.gdeltproject.org/api/v2/doc/doc';
export const WIKIMEDIA_ENDPOINT = 'https://en.wikipedia.org/w/api.php';
export const FREE_FALLBACK_ATTRIBUTION =
  'Free fallback sources via the GDELT Project (https://www.gdeltproject.org/) and Wikimedia/Wikipedia. Context leads only, not proof of demand or profit.';
const USER_AGENT = 'SATORO-GOJO/1.0 (https://github.com/veroomotavio-oss/-SATORO-GOJO; owner business research)';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'market', 'demand',
  'competitors', 'prices', 'price', 'business', 'businesses', 'small',
  'customers', 'online', 'service', 'services', 'zero', 'capital', 'cost',
  'costs', 'local', 'how', 'what', 'are', 'can', 'get', 'more', '2026',
]);

/** Significant query terms for keyless providers (long AI queries match nothing). */
export function queryTerms(query, max = 6) {
  const seen = new Set();
  const terms = [];
  for (const raw of String(query || '').toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 3 || STOPWORDS.has(raw) || seen.has(raw)) continue;
    seen.add(raw);
    terms.push(raw);
    if (terms.length >= max) break;
  }
  return terms;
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

function endpointFor(env, testVar, fallback) {
  const raw = env.NODE_ENV === 'test' && env[testVar] ? env[testVar] : fallback;
  let url;
  try { url = new URL(raw); } catch { return null; }
  const localTest = env.NODE_ENV === 'test' && ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (url.protocol !== 'https:' && !localTest) return null;
  return url;
}

function usableSource(title, href, excerpt, pageAge, retrievedAt) {
  let url;
  try { url = new URL(href); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048) return null;
  const cleanTitle = cleanText(title, 240);
  if (!cleanTitle) return null;
  return {
    title: cleanTitle,
    url: url.href,
    publisher: url.hostname.replace(/^www\./, '').slice(0, 160),
    excerpt: cleanText(excerpt, 700),
    pageAge: typeof pageAge === 'string' && pageAge ? pageAge.slice(0, 100) : null,
    retrievedAt,
  };
}

// GDELT asks for at most 1 request every 5 seconds. Serialize calls in this
// process so parallel discovery (3 opportunities) cannot burst it.
let gdeltChain = Promise.resolve();
let gdeltLastCallAt = 0;
function gdeltGate(minIntervalMs, sleep) {
  const run = gdeltChain.then(async () => {
    const wait = gdeltLastCallAt + minIntervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    gdeltLastCallAt = Date.now();
  });
  gdeltChain = run.catch(() => {});
  return run;
}

async function searchGdelt(terms, { env, fetchImpl, count, timeoutMs, retrievedAt, minIntervalMs, sleep }) {
  const url = endpointFor(env, 'GDELT_TEST_ENDPOINT', GDELT_ENDPOINT);
  if (!url) return { status: 'unavailable', sources: [] };
  url.searchParams.set('query', `${terms.join(' ')} sourcelang:eng`);
  url.searchParams.set('mode', 'artlist');
  url.searchParams.set('format', 'json');
  url.searchParams.set('maxrecords', String(Math.min(25, Math.max(5, count * 2))));
  url.searchParams.set('timespan', '1month');
  url.searchParams.set('sort', 'datedesc');
  await gdeltGate(minIntervalMs, sleep);
  const response = await fetchImpl(url, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const raw = await readBounded(response);
  if (!response.ok) return { status: 'unavailable', sources: [], httpStatus: response.status };
  let payload;
  try { payload = JSON.parse(raw || '{}'); } catch { return { status: 'unavailable', sources: [] }; }
  const articles = Array.isArray(payload?.articles) ? payload.articles.slice(0, 25) : [];
  const seen = new Set();
  const sources = [];
  for (const article of articles) {
    const source = usableSource(article?.title, article?.url, '', article?.seendate, retrievedAt);
    if (!source || seen.has(source.url)) continue;
    seen.add(source.url);
    sources.push(source);
    if (sources.length >= count) break;
  }
  return { status: sources.length ? 'sources_found' : 'no_sources', sources };
}

async function searchWikimedia(terms, { env, fetchImpl, count, timeoutMs, retrievedAt }) {
  const url = endpointFor(env, 'WIKI_TEST_ENDPOINT', WIKIMEDIA_ENDPOINT);
  if (!url) return { status: 'unavailable', sources: [] };
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', terms.slice(0, 5).join(' '));
  url.searchParams.set('gsrlimit', '10');
  url.searchParams.set('prop', 'extracts|info');
  url.searchParams.set('exintro', '1');
  url.searchParams.set('explaintext', '1');
  url.searchParams.set('exchars', '500');
  url.searchParams.set('inprop', 'url');
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  const response = await fetchImpl(url, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT, 'api-user-agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const raw = await readBounded(response);
  if (!response.ok) return { status: 'unavailable', sources: [], httpStatus: response.status };
  let payload;
  try { payload = JSON.parse(raw || '{}'); } catch { return { status: 'unavailable', sources: [] }; }
  const pages = Array.isArray(payload?.query?.pages) ? payload.query.pages.slice(0, 10) : [];
  // Relevance filter: Wikipedia search is loose; keep only pages that
  // actually mention at least two query terms (one for single-term queries).
  const needed = Math.min(2, terms.length);
  const seen = new Set();
  const sources = [];
  for (const page of pages) {
    const haystack = `${page?.title || ''} ${page?.extract || ''}`.toLowerCase();
    const hits = terms.filter((term) => haystack.includes(term)).length;
    if (hits < needed) continue;
    const source = usableSource(page?.title, page?.fullurl, page?.extract, null, retrievedAt);
    if (!source || seen.has(source.url)) continue;
    seen.add(source.url);
    sources.push(source);
    if (sources.length >= count) break;
  }
  return { status: sources.length ? 'sources_found' : 'no_sources', sources };
}

/**
 * Free fallback search. Same result shape as searchBrave, plus
 * mode:'free_fallback'. Never throws for provider problems, never invents
 * sources. In tests without explicit test endpoints it makes no network
 * calls, so unit/e2e suites stay offline.
 */
export async function searchFreeFallback(query, {
  env = process.env,
  fetchImpl = fetch,
  count = 5,
  timeoutMs = 15_000,
  gdeltMinIntervalMs = 5_500,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => new Date().toISOString(),
} = {}) {
  const retrievedAt = now();
  const cleanQuery = String(query || '').trim().slice(0, 600);
  const base = { mode: 'free_fallback', provider: 'GDELT + Wikimedia (free fallback)', retrievedAt, query: cleanQuery, attribution: FREE_FALLBACK_ATTRIBUTION };
  const terms = queryTerms(cleanQuery);
  if (!terms.length) {
    return { ...base, status: 'no_sources', evidenceLevel: 'hypothesis_only', sources: [], note: 'No searchable terms in research query. Unverified hypothesis.' };
  }
  if (env.NODE_ENV === 'test' && fetchImpl === fetch && !env.GDELT_TEST_ENDPOINT && !env.WIKI_TEST_ENDPOINT) {
    return { ...base, status: 'unavailable', evidenceLevel: 'hypothesis_only', sources: [], note: 'Free fallback disabled in tests without test endpoints. Unverified hypothesis.' };
  }
  const cappedCount = Math.min(10, Math.max(1, count));
  let gdelt = { status: 'unavailable', sources: [] };
  try {
    gdelt = await searchGdelt(terms, { env, fetchImpl, count: cappedCount, timeoutMs, retrievedAt, minIntervalMs: gdeltMinIntervalMs, sleep });
  } catch { /* fall through to Wikimedia */ }
  if (gdelt.sources.length) {
    return {
      ...base, status: 'sources_found', evidenceLevel: 'weak_sources', sources: gdelt.sources,
      note: 'Free fallback news sources (GDELT, past month). Weaker than Brave web search; evidence leads for review, not proof of demand or profit.',
    };
  }
  let wiki = { status: 'unavailable', sources: [] };
  try {
    wiki = await searchWikimedia(terms, { env, fetchImpl, count: cappedCount, timeoutMs, retrievedAt });
  } catch { /* both providers failed */ }
  if (wiki.sources.length) {
    return {
      ...base, status: 'sources_found', evidenceLevel: 'weak_sources', sources: wiki.sources,
      note: 'Free fallback encyclopedia context (Wikipedia). Background only, not current demand or price evidence.',
    };
  }
  const unavailable = gdelt.status === 'unavailable' && wiki.status === 'unavailable';
  return {
    ...base,
    status: unavailable ? 'unavailable' : 'no_sources',
    evidenceLevel: 'hypothesis_only',
    sources: [],
    note: unavailable
      ? 'Free fallback providers could not be reached or throttled the request. Unverified hypothesis.'
      : 'No usable free fallback sources returned. Treat as unverified hypothesis.',
  };
}

export function researchMode(env = process.env) {
  return braveConfigured(env) ? 'brave' : 'free_fallback';
}

/**
 * Research entry point: Brave first when a key exists; free fallback when
 * there is no key, and also if Brave returns no usable sources (labelled
 * free_fallback so the weaker evidence is never disguised as Brave).
 */
export async function searchResearch(query, options = {}) {
  const env = options.env || process.env;
  if (!braveConfigured(env)) return searchFreeFallback(query, options);
  const brave = await searchBrave(query, options);
  if (brave.status === 'sources_found') return { ...brave, mode: 'brave' };
  const fallback = await searchFreeFallback(query, options);
  if (fallback.status === 'sources_found') {
    return { ...fallback, note: `Brave returned no usable sources; ${fallback.note}` };
  }
  return { ...brave, mode: 'brave' };
}
