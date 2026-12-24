import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from './core23.mjs';

test('core23 lists all 23, none falsely done', () => {
  assert.equal(c.CORE23.length, 23);
  assert.ok(c.CORE23.every((r) => r.status !== 'done'));
  assert.equal(c.CORE23[14].status, 'blocked'); // Brave
});
test('research gate hypothesis without Brave', () => {
  assert.equal(c.researchGate({}).status, 'hypothesis_only');
  assert.equal(c.researchGate({ braveKeyPresent: true, sources: [{ url: 'https://a' }, { url: 'https://b' }, { url: 'https://c' }] }).status, 'evidence_backed');
});
test('zero-capital opportunity scores and estimates', () => {
  const r = c.evaluateOpportunity({ name: 'Salon replies', startupCostKes: 0, priceKes: 7500, expectedCustomersPerMonth: 2, monthlyCostKes: 0, demandSignal: true, fastToTest: true });
  assert.equal(r.zeroCapital, true); assert.equal(r.estimatedMonthlyProfitKes, 15000);
  assert.equal(r.recommendation, 'present_for_owner_approval');
});
test('regulated stock idea penalised', () => {
  const r = c.evaluateOpportunity({ startupCostKes: 100000, regulated: true, needsStock: true });
  assert.equal(r.recommendation, 'skip_or_research_more');
});
test('launch blocked without owner approval', () => {
  assert.equal(c.createLaunchPlan({ name: 'X' }).status, 'blocked_awaiting_owner_approval');
  const p = c.createLaunchPlan({ name: 'X', startupCostKes: 0 }, { ownerApproved: true });
  assert.equal(p.tasks.length, 7); assert.ok(p.tasks.every((t) => !t.externalAction));
});
test('website draft escapes and stays draft', () => {
  const w = c.generateWebsiteDraft({ name: '<script>x</script>', services: [{ name: 'Braids' }] });
  assert.ok(!w.html.includes('<script>x')); assert.equal(w.publishable, false); assert.ok(w.html.includes('DEMO CONCEPT'));
});
test('workforce assignment has no external permissions', () => {
  const a = c.assignWorkforce([{ id: 1, role: 'Sales' }, { id: 2, role: 'Nope' }]);
  assert.equal(a[0].assignedRole, 'Sales'); assert.ok(a.every((t) => !t.permissions.spend && !t.permissions.publish));
});
test('operations tick interrupts only for approvals/failures', () => {
  assert.equal(c.operationsTick({ jobs: [{ id: 'a', status: 'Queued' }] }).interruptOwner, false);
  assert.equal(c.operationsTick({ approvals: [{ status: 'Pending' }] }).interruptOwner, true);
});
test('marketing draft not posted, followups due, support escalation', () => {
  assert.ok(c.marketingCampaignDraft({ name: 'Orvanta' }).items.every((i) => !i.posted));
  assert.equal(c.followUpQueue([{ id: 1, nextFollowUp: '2026-12-24', stage: 'Lead' }], { at: '2026-12-24' }).length, 1);
  assert.equal(c.supportTriage('I want a refund, this is a scam').escalate, true);
  assert.equal(c.supportTriage('how much for braids, book tomorrow').category, 'booking_or_price');
});
test('finance reinvestment only from recorded net', () => {
  const f = c.financialIntelligence([{ type: 'income', amount: 10000 }, { type: 'expense', amount: 2000 }]);
  assert.equal(f.net, 8000); assert.equal(f.verified, false); assert.equal(f.reinvestment.reinvest, 4000);
});
test('payment never claimed without evidence', () => {
  assert.equal(c.paymentVerificationGate({ method: 'M-Pesa' }).claimPaid, false);
  assert.equal(c.paymentVerificationGate({ proofCode: 'X', amountMatches: true, recipientMatches: true }).claimPaid, true);
});
test('supplier comparison flags unverified', () => {
  const s = c.supplierComparison([{ name: 'A', priceKes: 1000, deliveryDays: 1, verified: true }, { name: 'B', priceKes: 100, deliveryDays: 1 }]);
  assert.ok(s.find((x) => x.name === 'B').fraudCheck.includes('Unverified'));
});
test('order flow and refund gate', () => {
  assert.equal(c.orderTransition({ status: 'new' }, 'delivered').ok, false);
  assert.equal(c.orderTransition({ status: 'delivered' }, 'refunded').ok, false);
  assert.equal(c.orderTransition({ status: 'delivered' }, 'refunded', { ownerApproved: true }).ok, true);
});
test('legal checklist is not advice', () => {
  assert.equal(c.legalResearchChecklist({}).status, 'research_checklist_not_legal_advice');
});
test('approval centre priority and sleep rule', () => {
  const a = c.approvalCentre([{ id: 1, kind: 'publish', status: 'Pending' }, { id: 2, kind: 'payment', status: 'Pending' }]);
  assert.equal(a[0].id, 2); assert.ok(a.every((x) => x.noAlarmWhileSleeping));
});
test('multi-business, growth, integrations honest', () => {
  const m = c.multiBusinessReport([{ id: 'a', financeEntries: [{ type: 'income', amount: 500 }] }, { id: 'b', financeEntries: [{ type: 'expense', amount: 200 }] }]);
  assert.equal(m.combinedNet, 300);
  assert.equal(c.growthPlan({ net: 0 }).status, 'prove_first');
  const h = c.integrationHealth().integrations;
  assert.equal(h.find((x) => x.id === 'whatsapp').status, 'skipped');
  assert.equal(h.find((x) => x.id === 'brave').status, 'pending_owner_decision');
});
test('ceo report and owner summary NOT DONE', () => {
  const s = c.ownerCommandSummary({ financeEntries: [{ type: 'income', amount: 100 }] });
  assert.equal(s.status, 'NOT DONE'); assert.equal(s.core23.length, 23);
});
