import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchBrave, braveConfigured } from './brave.mjs';

const fakeFetch = (payload, status = 200) => async (url, opts) => {
  assert.equal(opts.headers['x-subscription-token'], 'test-key');
  assert.match(String(url), /api\.search\.brave\.com/);
  assert.match(String(url), /freshness=pm/);
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
};

test('no BRAVE_API_KEY => not_configured hypothesis, no fetch', async () => {
  let called = false;
  const r = await searchBrave('kenya salons', { env: {}, fetchImpl: async () => { called = true; } });
  assert.equal(r.status, 'not_configured');
  assert.equal(r.evidenceLevel, 'hypothesis_only');
  assert.equal(called, false);
  assert.equal(braveConfigured({ BRAVE_API_KEY: ' x ' }), true);
  assert.equal(braveConfigured({ BRAVE_SEARCH_API_KEY: 'x' }), false); // BRAVE_API_KEY only
});

test('live results become deduped https sources with links', async () => {
  const r = await searchBrave('kenya salon demand', {
    env: { BRAVE_API_KEY: 'test-key' },
    fetchImpl: fakeFetch({ web: { results: [
      { title: '<b>Demand</b> grows', url: 'https://example.com/a', description: 'Bookings <i>up</i>', page_age: '2026-12-20' },
      { title: 'Dup', url: 'https://example.com/a', description: 'x' },
      { title: 'Bad', url: 'http://example.com/b', description: 'x' },
    ] } }),
  });
  assert.equal(r.status, 'sources_found');
  assert.equal(r.sources.length, 1);
  assert.equal(r.sources[0].title, 'Demand grows');
  assert.equal(r.sources[0].publisher, 'example.com');
});

test('429 quota => unavailable hypothesis, no fake sources', async () => {
  const r = await searchBrave('x', { env: { BRAVE_API_KEY: 'test-key' }, fetchImpl: fakeFetch({}, 429) });
  assert.equal(r.status, 'unavailable');
  assert.deepEqual(r.sources, []);
  assert.match(r.note, /credit|rate limit/);
});

test('empty results => no_sources hypothesis', async () => {
  const r = await searchBrave('x', { env: { BRAVE_API_KEY: 'test-key' }, fetchImpl: fakeFetch({ web: { results: [] } }) });
  assert.equal(r.status, 'no_sources');
  assert.equal(r.evidenceLevel, 'hypothesis_only');
});
