import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  approveToBuildGate,
  capitalTier,
  evidenceConfidence,
  rankOpportunities,
  researchStatusLabel,
  scoreOpportunity,
  separateFactsAndAssumptions,
  validateOpportunityEvidence,
} from './discovery-evidence.mjs';

const NOW = Date.parse('2026-12-24T00:00:00Z');
const src = (publisher, daysAgo = 5) => ({
  title: `${publisher} report`,
  url: `https://${publisher}.example/report`,
  publisher,
  excerpt: 'lead only',
  retrievedAt: new Date(NOW - daysAgo * 86_400_000).toISOString(),
});

const base = (overrides = {}) => ({
  title: 'WhatsApp booking replies for salons',
  audience: 'Nakuru salons',
  problem: 'Missed booking messages',
  idea: 'Instant reply + booking demo',
  startupCostKes: 0,
  zeroCapitalPath: 'Free demo, owner outreach, deposit before build',
  validationSteps: ['DM 10 salons', 'Offer free demo'],
  risks: ['Salons may not pay'],
  competitors: [{ name: 'Manual WhatsApp replies' }],
  pricing: { note: 'unknown — ask in outreach' },
  demand: { note: 'unknown — no observed signal yet' },
  research: { status: 'not_configured', sources: [] },
  ...overrides,
});

test('zero-capital ranks above paid, top 3 only', () => {
  const ranked = rankOpportunities([
    base({ title: 'Paid ads agency', startupCostKes: 50_000 }),
    base({ title: 'Zero capital A' }),
    base({ title: 'Low capital', startupCostKes: 3_000 }),
    base({ title: 'Zero capital B' }),
  ], { now: NOW });
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].capitalTier, 'zero');
  assert.ok(ranked.every((r) => r.opportunity.title !== 'Paid ads agency'));
  assert.deepEqual(ranked.map((r) => r.rank), [1, 2, 3]);
});

test('confidence needs count, diversity, freshness', () => {
  assert.equal(evidenceConfidence([], { now: NOW }).level, 'none');
  const one = evidenceConfidence([src('a')], { now: NOW });
  assert.ok(one.score < 50 && one.reasons.length > 0);
  const strong = evidenceConfidence([src('a'), src('b'), src('c')], { now: NOW });
  assert.equal(strong.score, 100);
  assert.equal(strong.level, 'high');
  assert.equal(strong.distinctPublishers, 3);
  const stale = evidenceConfidence([src('a', 800), src('b', 800)], { now: NOW });
  assert.ok(stale.score < strong.score);
  // Invalid (http / missing publisher) sources are ignored, not counted.
  assert.equal(evidenceConfidence([{ title: 'x', url: 'http://a.example', publisher: 'a' }], { now: NOW }).sourceCount, 0);
});

test('facts without attached sources are downgraded to assumptions', () => {
  const opp = base({
    research: { status: 'sources_found', sources: [src('a')] },
    claims: [
      { text: 'Salons lose bookings', kind: 'fact', sourceUrls: ['https://a.example/report'] },
      { text: 'Everyone will pay KES 5,000', kind: 'fact' },
      { text: 'Owners check WhatsApp hourly', kind: 'assumption' },
    ],
  });
  const { verifiedFacts, assumptions } = separateFactsAndAssumptions(opp);
  assert.equal(verifiedFacts.length, 1);
  assert.equal(assumptions.length, 2);
});

test('competitor/pricing/demand/risk fields are required', () => {
  assert.equal(validateOpportunityEvidence(base()).ok, true);
  const bad = validateOpportunityEvidence(base({ competitors: [], pricing: '', demand: '', risks: [] }));
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 4);
  assert.equal(validateOpportunityEvidence(base({ startupCostKes: -1 })).ok, false);
});

test('verified approval blocked without sources + original-page review', () => {
  const noSources = approveToBuildGate(base(), { mode: 'verified', reviewedOriginalPages: true });
  assert.equal(noSources.allowed, false);
  assert.equal(noSources.status, 'blocked');

  const withSources = base({ research: { status: 'sources_found', sources: [src('a'), src('b'), src('c')] } });
  const unreviewed = approveToBuildGate(withSources, { mode: 'verified', reviewedOriginalPages: false });
  assert.equal(unreviewed.allowed, false);
  assert.ok(unreviewed.blockers.some((b) => b.includes('Original pages')));

  const verified = approveToBuildGate(withSources, { mode: 'verified', reviewedOriginalPages: true });
  assert.equal(verified.allowed, true);
  assert.equal(verified.status, 'verified');
});

test('hypothesis approval allowed but stays labelled hypothesis-only', () => {
  const gate = approveToBuildGate(base(), { mode: 'hypothesis' });
  assert.equal(gate.allowed, true);
  assert.equal(gate.status, 'hypothesis');
  assert.match(gate.label, /Hypothesis only/);
  assert.match(researchStatusLabel('not_configured'), /hypothesis only/i);
  assert.match(researchStatusLabel('whatever'), /Hypothesis only/);
});

test('score breakdown is zero-capital-first and bounded', () => {
  const zero = scoreOpportunity(base(), { now: NOW });
  const paid = scoreOpportunity(base({ startupCostKes: 100_000 }), { now: NOW });
  assert.ok(zero.score > paid.score);
  assert.ok(zero.score <= 100 && paid.score >= 0);
  assert.equal(capitalTier(0), 'zero');
  assert.equal(capitalTier(undefined), 'unknown');
});
