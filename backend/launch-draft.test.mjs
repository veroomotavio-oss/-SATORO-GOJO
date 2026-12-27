import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launchDraft, growthPlan, renderDemoPage, escapeHtml, LAUNCH_JOB_TYPES } from './launch-draft.mjs';
import { validateJobRequest } from './job-drafts.mjs';
import { INTERNAL_HANDLERS } from './worker.mjs';

const AT = '2026-12-27T06:00:00.000Z';

test('launch_draft is queueable and wired into worker, external still rejected', () => {
  for (const type of LAUNCH_JOB_TYPES) {
    assert.equal(validateJobRequest({ type, payload: {} }).ok, true, type);
    assert.equal(typeof INTERNAL_HANDLERS[type], 'function', type);
  }
  assert.equal(validateJobRequest({ type: 'publish_site', payload: {} }).ok, false);
});

test('unapproved opportunity creates no artifact, awaits owner yes', async () => {
  const out = await launchDraft({ payload: { businessName: 'Glow Bookings' } }, AT);
  assert.equal(out.status, 'awaiting_owner_approval');
  assert.equal(out.approvalRequired, true);
  assert.equal(out.published, false);
  assert.equal(out.spentKes, 0);
  assert.equal(out.demoPage, undefined);
});

test('approved opportunity builds draft, branding, catalogue and DEMO page', async () => {
  const out = await launchDraft({
    payload: {
      ownerApproved: true,
      businessName: 'Glow <Bookings>',
      opportunity: {
        id: 'glow', title: 'Salon bookings', audience: 'salons',
        problem: 'missed WhatsApp bookings', idea: 'Booking page for salons',
      },
      catalogue: [
        { name: 'Starter booking page', description: 'Demo first', priceMinor: 1250000, currency: 'KES' },
        { name: 'Bad price', priceMinor: -5 },
        { name: '' },
      ],
      branding: { palette: ['#111111', 'red;}</style><script>'], tone: 'clean' },
    },
  }, AT);
  assert.equal(out.status, 'draft_ready_for_owner_review');
  assert.equal(out.published, false);
  assert.equal(out.sent, false);
  assert.equal(out.spentKes, 0);
  assert.equal(out.draft.selectedName, 'Glow <Bookings>');
  assert.equal(out.draft.connections.hosting, 'not_connected');
  assert.equal(out.draft.connections.checkout, 'not_connected');
  assert.ok(out.draft.website.catalogueItems.some((i) => i.priceMinor === 1250000));
  assert.ok(out.readiness.blockers.length > 0);
  assert.match(out.demoPage.html, /DEMO — not a live business yet/);
  assert.match(out.demoPage.html, /Glow &lt;Bookings&gt;/);
  assert.doesNotMatch(out.demoPage.html, /<script>/);
  assert.doesNotMatch(out.demoPage.html, /<Bookings>/);
  assert.match(out.demoPage.html, /KES 12,500/);
  assert.equal(out.demoPage.bytes, Buffer.byteLength(out.demoPage.html));
});

test('growth plan: no recorded profit means zero-capital only', () => {
  const plan = growthPlan([]);
  assert.equal(plan.recommendation, 'zero_capital_only');
  assert.equal(plan.recordedNet, 0);
  assert.deepEqual(plan.allocations, []);
  assert.equal(plan.spent, 0);
});

test('growth plan: recorded profit split sums to profit, spends nothing', () => {
  const plan = growthPlan([
    { kind: 'Income', amount: 20000, currency: 'KES', createdAt: AT },
    { kind: 'Expense', amount: 5000, currency: 'KES', createdAt: AT },
    { kind: 'Income', amount: 'junk', currency: 'KES', createdAt: AT },
  ]);
  assert.equal(plan.recordedNet, 15000);
  const total = plan.allocations.reduce((s, a) => s + a.amount, 0);
  assert.equal(Math.round(total * 100) / 100, 15000);
  assert.equal(plan.approvalRequiredForSpend, true);
  assert.equal(plan.spent, 0);
});

test('escapeHtml and demo page carry no scripts or external assets', () => {
  assert.equal(escapeHtml('<a href="x">'), '&lt;a href=&quot;x&quot;&gt;');
  const html = renderDemoPage({
    selectedName: 'Test', branding: { palette: [] },
    website: { landing: { headline: 'Hi', subheadline: '', callToAction: 'Enquire' }, catalogueItems: [] },
  });
  assert.doesNotMatch(html, /<script|http:\/\/|https:\/\//);
});
