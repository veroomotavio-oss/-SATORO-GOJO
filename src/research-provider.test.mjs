import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAVE_ADAPTER_SPEC, canonicalSourceUrl, normaliseBraveResults, createResearchProvider,
} from './research-provider.mjs';

const payload = {
  web: {
    results: [
      {
        title: 'Nakuru <b>salon</b> prices',
        url: 'https://www.example.co.ke/prices?utm_source=x#top',
        description: 'Braids from <i>KES 1,500</i>  in Nakuru.',
        page_age: '2026-12-01',
      },
      { title: 'Duplicate of the first', url: 'https://www.example.co.ke/prices', description: 'dup' },
      { title: 'Insecure', url: 'http://example.com/page', description: 'http is dropped' },
      { title: 'Credentialed', url: 'https://user:pass@example.com/page', description: 'dropped' },
      { title: '', url: 'https://example.org/empty-title', description: 'dropped' },
      { title: 'Second source', url: 'https://news.example.org/story', description: 'Market note.' },
      'not-an-object',
    ],
  },
};

test('adapter spec is gated, server-side and carries no secret value', () => {
  assert.equal(BRAVE_ADAPTER_SPEC.serverSideOnly, true);
  assert.equal(BRAVE_ADAPTER_SPEC.ownerApprovalRequiredToEnable, true);
  assert.equal(BRAVE_ADAPTER_SPEC.mayIncurCharges, true);
  assert.equal(BRAVE_ADAPTER_SPEC.envVarName, 'BRAVE_SEARCH_API_KEY'); // name only
  assert.ok(BRAVE_ADAPTER_SPEC.endpoint.startsWith('https://'));
});

test('normalisation: https-only, deduped, HTML stripped, capped', () => {
  const sources = normaliseBraveResults(payload, { retrievedAt: '2026-12-24T00:00:00Z' });
  assert.equal(sources.length, 2);
  assert.deepEqual(sources[0], {
    title: 'Nakuru salon prices',
    url: 'https://www.example.co.ke/prices',
    publisher: 'example.co.ke',
    excerpt: 'Braids from KES 1,500 in Nakuru.',
    pageAge: '2026-12-01',
    retrievedAt: '2026-12-24T00:00:00Z',
  });
  assert.equal(sources[1].publisher, 'news.example.org');
  assert.equal(normaliseBraveResults(null).length, 0);
  assert.equal(normaliseBraveResults({ web: { results: 'nope' } }).length, 0);
  assert.equal(canonicalSourceUrl('https://EXAMPLE.com/a?gclid=1&keep=2'), 'https://example.com/a?keep=2');
  assert.equal(canonicalSourceUrl('not a url'), null);
});

test('no key = hypothesis_only and fetch is never called', async () => {
  let fetchCalls = 0;
  const provider = createResearchProvider({
    fetchImpl: async () => { fetchCalls += 1; throw new Error('must not be called'); },
  });
  assert.deepEqual(await provider.status(), {
    provider: 'Brave Search', configured: false, mode: 'hypothesis_only',
    serverSideOnly: true, mayIncurCharges: true,
  });
  const result = await provider.search('salon booking demand Nakuru');
  assert.equal(fetchCalls, 0);
  assert.equal(result.status, 'hypothesis_only');
  assert.equal(result.researchStatus, 'not_configured');
  assert.equal(result.provider, null);
  assert.deepEqual(result.sources, []);
  assert.deepEqual(result.facts, []);
  assert.equal(result.assumptions.length, 1);
  // Blank key counts as no key; empty query searches nothing.
  const blank = createResearchProvider({ apiKey: '   ', fetchImpl: async () => { fetchCalls += 1; } });
  assert.equal((await blank.search('x')).researchStatus, 'not_configured');
  assert.equal((await provider.search('   ')).researchStatus, 'no_sources');
  assert.equal(fetchCalls, 0);
});

test('with a key: bounded request, normalised sources, facts vs assumptions', async () => {
  const seen = [];
  const provider = createResearchProvider({
    apiKey: 'test-key-not-a-real-secret',
    fetchImpl: async (url, init) => {
      seen.push({ url: String(url), headers: init.headers });
      return { ok: true, status: 200, text: async () => JSON.stringify(payload) };
    },
  });
  assert.equal((await provider.status()).mode, 'live_search');
  const result = await provider.search('salon prices Nakuru', {
    country: 'KE',
    claims: [
      { text: 'A Nakuru salon lists braid prices online.', kind: 'fact', sourceUrls: ['https://www.example.co.ke/prices'] },
      { text: 'Demand will double next year.', kind: 'fact', sourceUrls: [] },
      { text: 'Owners will pay KES 2,000/month.', kind: 'assumption' },
    ],
  });
  assert.equal(result.status, 'sources_found');
  assert.equal(result.sources.length, 2);
  // Only the source-citing claim is a fact; snippets alone promote nothing.
  assert.deepEqual(result.facts, [
    { text: 'A Nakuru salon lists braid prices online.', sourceUrls: ['https://www.example.co.ke/prices'] },
  ]);
  assert.equal(result.assumptions.length, 2);
  const request = new URL(seen[0].url);
  assert.equal(request.searchParams.get('count'), '5');
  assert.equal(request.searchParams.get('country'), 'KE');
  assert.equal(request.searchParams.get('safesearch'), 'moderate');
  assert.equal(seen[0].headers['x-subscription-token'], 'test-key-not-a-real-secret');
  // The key never appears in anything returned to callers.
  assert.equal(JSON.stringify(result).includes('test-key-not-a-real-secret'), false);
  assert.equal(JSON.stringify(await provider.status()).includes('test-key'), false);
});

test('provider failures degrade to hypothesis_only without leaking detail', async () => {
  const cases = [
    { fetchImpl: async () => ({ ok: false, status: 429, text: async () => '' }), note: /rate limit or quota/ },
    { fetchImpl: async () => ({ ok: false, status: 500, text: async () => '' }), note: /HTTP 500/ },
    { fetchImpl: async () => { throw new Error('boom with test-key inside'); }, note: /could not be reached/ },
    { fetchImpl: async () => ({ ok: true, status: 200, text: async () => '{not json' }), note: /could not be reached/ },
    { fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ web: { results: [] } }) }), note: /No usable public sources/ },
  ];
  for (const { fetchImpl, note } of cases) {
    const provider = createResearchProvider({ apiKey: 'test-key', fetchImpl });
    const result = await provider.search('anything');
    assert.equal(result.status, 'hypothesis_only');
    assert.deepEqual(result.sources, []);
    assert.match(result.note, note);
    assert.equal(JSON.stringify(result).includes('test-key'), false);
  }
  // Configured but no fetch, and non-HTTPS endpoint: both unavailable.
  assert.equal((await createResearchProvider({ apiKey: 'k' }).search('x')).researchStatus, 'unavailable');
  const insecure = createResearchProvider({
    apiKey: 'k', endpoint: 'http://api.example.com/search',
    fetchImpl: async () => { throw new Error('must not be called'); },
  });
  assert.equal((await insecure.search('x')).researchStatus, 'unavailable');
});
