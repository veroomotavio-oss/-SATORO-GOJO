import test from 'node:test';
import assert from 'node:assert/strict';
import * as a from './autonomous17.mjs';

const seeds = [
  { name: 'Salon WhatsApp replies', startupCostKes: 0, priceKes: 7500, expectedCustomersPerMonth: 2, monthlyCostKes: 0, demandSignal: true, fastToTest: true },
  { name: 'Stock shop', startupCostKes: 200000, needsStock: true, priceKes: 1000, expectedCustomersPerMonth: 10, monthlyCostKes: 5000 },
];

test('autonomous17 lists 17, none falsely done, internet blocked', () => {
  assert.equal(a.AUTONOMOUS17.length, 17);
  assert.ok(a.AUTONOMOUS17.every((r) => r.status !== 'done'));
  assert.equal(a.AUTONOMOUS17[10].status, 'blocked');
});
test('discovery needs no owner input, zero-capital first, hypothesis gate', () => {
  const d = a.discoveryCycle(seeds);
  assert.equal(d.ownerInputRequired, false);
  assert.equal(d.status, 'hypothesis_only_brave_pending');
  assert.deepEqual(d.zeroCapitalFirst, ['Salon WhatsApp replies']);
});
test('strongest selected with reason and alternatives', () => {
  const p = a.selectStrongest(seeds);
  assert.equal(p.selected.name, 'Salon WhatsApp replies');
  assert.ok(p.reason.includes('zero-capital'));
  assert.equal(p.alternatives.length, 1);
});
test('preparation autonomous: spends/sends/publishes nothing', () => {
  const p = a.prepareBusiness({ name: 'Orvanta Salon Replies', priceKes: 7500, services: [{ name: 'Booking replies' }] });
  assert.equal(p.spentKes, 0); assert.equal(p.sentAnything, false); assert.equal(p.publishedAnything, false);
  assert.equal(p.websiteDraft.publishable, false);
  assert.equal(p.workforce.length, 7);
  assert.equal(p.launchPlanPreview.status, 'blocked_awaiting_owner_approval');
});
test('launch gated; queued tasks are not launched', () => {
  assert.equal(a.launchBusiness(seeds[0]).launched, false);
  const l = a.launchBusiness(seeds[0], { ownerApproved: true });
  assert.equal(l.status, 'launch_tasks_queued'); assert.equal(l.launched, false);
});
test('workforce cycle reassigns failed with least permissions', () => {
  const w = a.workforceCycle([{ id: 1, status: 'Done' }, { id: 2, status: 'Failed', role: 'Sales' }]);
  assert.equal(w.done, 1); assert.equal(w.reassigned.length, 1);
  assert.equal(w.reassigned[0].permissions.spend, false);
});
test('operations/customer/finance cycles honest gates', () => {
  assert.equal(a.operationsCycle({}).noAlarmWhileSleeping, true);
  const c = a.customerSalesCycle({ businessName: 'Orvanta', leads: [{ id: 1, nextFollowUp: '2026-12-24', stage: 'Lead' }], messages: [{ id: 9, text: 'refund scam' }] }, { at: '2026-12-24' });
  assert.equal(c.followUpsDue.length, 1); assert.equal(c.support[0].escalate, true);
  const f = a.financeGrowthCycle([{ type: 'income', amount: 1000 }]);
  assert.equal(f.finance.net, 1000); assert.equal(f.growth.status, 'expand_what_worked');
});
test('command centre morning briefing honest, NOT DONE', () => {
  const cc = a.commandCentre({ opportunities: seeds, financeEntries: [] });
  assert.equal(cc.status, 'NOT DONE');
  assert.ok(cc.lines[0].startsWith('Good morning, Sir.'));
  assert.ok(cc.lines.join(' ').includes('hypothesis_only_brave_pending'));
  assert.ok(cc.lines.join(' ').includes('Spent KES 0'));
});
test('approval policy routine vs sensitive', () => {
  assert.equal(a.approvalPolicy({ kind: 'research' }).autonomous, true);
  assert.equal(a.approvalPolicy({ kind: 'spend' }).needsOwnerBasicYes, true);
  assert.equal(a.approvalPolicy({ kind: 'legal' }).autonomous, false);
});
test('portfolio and reliability duplicate block', () => {
  assert.equal(a.portfolioCycle([{ id: 'a', financeEntries: [{ type: 'income', amount: 300 }] }]).combinedNet, 300);
  assert.equal(a.reliabilityCheck([{ idempotencyKey: 'x' }, { idempotencyKey: 'x' }]).safe, false);
  assert.equal(a.reliabilityCheck([{ idempotencyKey: 'x' }, { idempotencyKey: 'y' }]).safe, true);
});
