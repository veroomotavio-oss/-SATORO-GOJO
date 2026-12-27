import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchFreeFallback, searchResearch, researchMode, queryTerms } from './free-search.mjs';

const noSleep = async () => {};
const opts = { env: {}, gdeltMinIntervalMs: 0, sleep: noSleep };

test('queryTerms strips stopwords and caps terms', () => {
  assert.deepEqual(queryTerms('Kenya small business WhatsApp bookings demand salons'), ['kenya', 'whatsapp', 'bookings', 'salons']);
  assert.deepEqual(queryTerms(''), []);
});

test('GDELT news becomes deduped https free_fallback sources', async () => {
  const fetchImpl = async (url, init) => {
    assert.match(String(url), /api\.gdeltproject\.org/);
    assert.match(init.headers['user-agent'], /SATORO-GOJO/);
    return new Response(JSON.stringify({ articles: [
      { title: 'Kenya salons take WhatsApp bookings', url: 'https://news.example.co.ke/a', domain: 'news.example.co.ke', seendate: '20261226T120000Z' },
      { title: 'Dup', url: 'https://news.example.co.ke/a', domain: 'news.example.co.ke' },
      { title: 'Bad', url: 'http://news.example.co.ke/b', domain: 'news.example.co.ke' },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const r = await searchFreeFallback('Kenya WhatsApp bookings salons', { ...opts, fetchImpl });
  assert.equal(r.status, 'sources_found');
  assert.equal(r.mode, 'free_fallback');
  assert.equal(r.evidenceLevel, 'weak_sources');
  assert.equal(r.sources.length, 1);
  assert.equal(r.sources[0].publisher, 'news.example.co.ke');
  assert.match(r.attribution, /GDELT Project/);
});

test('GDELT 429 falls through to relevance-filtered Wikimedia', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('gdeltproject')) return new Response('Please limit requests to one every 5 seconds', { status: 429 });
    assert.match(String(url), /en\.wikipedia\.org/);
    return new Response(JSON.stringify({ query: { pages: [
      { title: 'WhatsApp', fullurl: 'https://en.wikipedia.org/wiki/WhatsApp', extract: 'WhatsApp is used by businesses in Kenya for customer bookings.' },
      { title: 'IKEA', fullurl: 'https://en.wikipedia.org/wiki/IKEA', extract: 'IKEA is a Swedish furniture conglomerate.' },
    ] } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const r = await searchFreeFallback('Kenya WhatsApp bookings', { ...opts, fetchImpl });
  assert.equal(r.status, 'sources_found');
  assert.equal(r.sources.length, 1);
  assert.equal(r.sources[0].title, 'WhatsApp');
  assert.match(r.note, /encyclopedia context/);
});

test('no usable sources anywhere => hypothesis_only, nothing invented', async () => {
  const fetchImpl = async (url) => String(url).includes('gdeltproject')
    ? new Response(JSON.stringify({ articles: [] }), { status: 200 })
    : new Response(JSON.stringify({ query: { pages: [{ title: 'IKEA', fullurl: 'https://en.wikipedia.org/wiki/IKEA', extract: 'Furniture.' }] } }), { status: 200 });
  const r = await searchFreeFallback('Kenya WhatsApp bookings', { ...opts, fetchImpl });
  assert.equal(r.status, 'no_sources');
  assert.equal(r.evidenceLevel, 'hypothesis_only');
  assert.deepEqual(r.sources, []);
});

test('both providers down => unavailable hypothesis, sanitized note', async () => {
  const fetchImpl = async () => { throw new Error('boom secret'); };
  const r = await searchFreeFallback('Kenya WhatsApp bookings', { ...opts, fetchImpl });
  assert.equal(r.status, 'unavailable');
  assert.equal(r.evidenceLevel, 'hypothesis_only');
  assert.ok(!r.note.includes('secret'));
});

test('test env without test endpoints makes no network call', async () => {
  const r = await searchFreeFallback('Kenya WhatsApp bookings', { env: { NODE_ENV: 'test' } });
  assert.equal(r.status, 'unavailable');
  assert.match(r.note, /disabled in tests/);
});

test('searchResearch: no Brave key => free fallback; key => Brave first', async () => {
  assert.equal(researchMode({}), 'free_fallback');
  assert.equal(researchMode({ BRAVE_API_KEY: 'x' }), 'brave');
  const gdeltOnly = async () => new Response(JSON.stringify({ articles: [
    { title: 'Kenya news', url: 'https://news.example.co.ke/x', domain: 'news.example.co.ke' },
  ] }), { status: 200 });
  const free = await searchResearch('Kenya WhatsApp bookings', { ...opts, fetchImpl: gdeltOnly });
  assert.equal(free.mode, 'free_fallback');
  const braveFirst = async (url) => {
    assert.match(String(url), /api\.search\.brave\.com/);
    return new Response(JSON.stringify({ web: { results: [
      { title: 'Brave result', url: 'https://example.com/a', description: 'Demand' },
    ] } }), { status: 200 });
  };
  const brave = await searchResearch('Kenya WhatsApp bookings', { ...opts, env: { BRAVE_API_KEY: 'test-key' }, fetchImpl: braveFirst });
  assert.equal(brave.mode, 'brave');
  assert.equal(brave.provider, 'Brave Search');
  assert.ok(!JSON.stringify(brave).includes('test-key'));
});
