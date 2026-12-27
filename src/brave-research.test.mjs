import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autonomousQueries, opportunityQuery, scoreEvidence, rankOpportunities, researchIsStale, summariseResearchRun } from './brave-research.mjs';

const research = (n) => ({
  status: n ? 'sources_found' : 'not_configured',
  sources: Array.from({ length: n }, (_, i) => ({
    title: `Salon bookings demand price ${i}`, url: `https://example${i}.com/x`,
    publisher: `example${i}.com`, excerpt: 'customers demand bookings KES price WhatsApp free deposit',
  })),
});

test('autonomous queries need no owner idea and rotate daily', () => {
  const a = autonomousQueries({ at: '2026-12-24T00:00:00Z' });
  const b = autonomousQueries({ at: '2026-12-25T00:00:00Z' });
  assert.equal(a.length, 3);
  assert.notDeepEqual(a, b);
  assert.ok(a.every((q) => q.length > 10));
});

test('no live sources => score 0 hypothesis only', () => {
  const s = scoreEvidence({ startupCost: 'KES 0', zeroCapitalPath: 'free' }, research(0));
  assert.equal(s.score, 0);
  assert.equal(s.evidenceLevel, 'hypothesis_only');
});

test('live sources score and rank zero-capital first', () => {
  const ranked = rankOpportunities([
    { title: 'Weak', startupCost: 'KES 50000', zeroCapitalPath: '', research: research(1) },
    { title: 'Strong', startupCost: 'KES 0', zeroCapitalPath: 'free deposit first', research: research(5) },
  ]);
  assert.equal(ranked[0].title, 'Strong');
  assert.equal(ranked[0].recommended, true);
  assert.ok(ranked[0].evidence.score > ranked[1].evidence.score);
});

test('opportunity query includes demand competitors prices', () => {
  assert.match(opportunityQuery({ title: 'Salon bookings', audience: 'salons', problem: 'missed DMs' }), /demand competitors prices/);
});

test('stale after 24h, fresh before', () => {
  assert.equal(researchIsStale('2026-12-23T00:00:00Z', { at: '2026-12-24T01:00:00Z' }), true);
  assert.equal(researchIsStale('2026-12-24T00:00:00Z', { at: '2026-12-24T12:00:00Z' }), false);
  assert.equal(researchIsStale(null), true);
});

test('free fallback evidence is capped weak, never live_sources', () => {
  const fallback = { ...research(5), mode: 'free_fallback' };
  const s = scoreEvidence({ startupCost: 'KES 0', zeroCapitalPath: 'free deposit first' }, fallback);
  assert.ok(s.score <= 49);
  assert.equal(s.evidenceLevel, 'weak_sources');
  const summary = summariseResearchRun([fallback]);
  assert.equal(summary.mode, 'free_fallback');
  assert.equal(summary.evidenceLevel, 'weak_sources');
});

test('run summary hypothesis when no sources, links only when live', () => {
  assert.equal(summariseResearchRun([{ status: 'not_configured', sources: [] }]).evidenceLevel, 'hypothesis_only');
  const live = summariseResearchRun([research(2)]);
  assert.equal(live.evidenceLevel, 'live_sources');
  assert.equal(live.topSources.length, 2);
  assert.equal(live.topSources[0].excerpt, undefined);
});
