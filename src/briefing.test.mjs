import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from './briefing.mjs';

const at = '2026-12-24T12:00:00.000Z';
const workspace = {
  projects: [{ id: 'p1', businessId: 'orvanta' }, { id: 'p2' }],
  tasks: [{ id: 't1', projectId: 'p1', done: false }, { id: 't2', projectId: 'p2', done: true }],
  customers: [{ id: 'c1', stage: 'Lead', businessId: 'orvanta' }, { id: 'c2', stage: 'Customer' }],
  financeEntries: [
    { id: 'f1', title: 'Deposit', amount: 10000, kind: 'Income', category: 'Sales', businessId: 'orvanta', createdAt: '2026-12-01T00:00:00.000Z' },
    { id: 'f2', title: 'Data', amount: 1000, kind: 'Expense', category: 'Tools', businessId: 'orvanta', createdAt: '2026-12-02T00:00:00.000Z' },
    { id: 'f3', title: 'Legacy', amount: 500, kind: 'Income', category: 'Sales', createdAt: '2026-12-03T00:00:00.000Z' },
  ],
  approvals: [{ id: 'a1', status: 'Pending', businessId: 'orvanta' }],
  opportunities: [],
  moduleRecords: {
    businesses: [{ id: 'orvanta', name: 'Orvanta' }],
    crmLeads: [{ id: 'l1', name: 'Salon', stage: 'Hot Lead', businessId: 'orvanta', nextFollowUpAt: '2026-12-23T00:00:00.000Z' }],
    invoices: [{ id: 'i1', total: 7500, amountPaid: 0, status: 'Sent', businessId: 'orvanta', dueAt: '2026-12-20T00:00:00.000Z' }],
    contentDrafts: [{ id: 'd1', title: 'Hook', status: 'Draft', businessId: 'orvanta' }],
    campaigns: [{ id: 'cp1', title: 'Launch', status: 'Active', businessId: 'orvanta' }],
    workforceJobs: [{ id: 'j1', agentId: 'sales', status: 'Blocked', businessId: 'orvanta' }],
    inventory: [{ id: 's1', product: 'Scrubber', quantityOnHand: 2, reorderLevel: 5, landedUnitCost: 1000, businessId: 'orvanta' }],
    orders: [{ id: 'o1', amount: 10000, status: 'paid', businessId: 'orvanta', createdAt: at }],
  },
};

test('briefing scopes to one business and wires domain modules', () => {
  const b = buildBriefing(workspace, { businessId: 'orvanta', at });
  assert.equal(b.businessId, 'orvanta');
  assert.equal(b.finance.summary.income, 10000);
  assert.equal(b.finance.summary.net, 9000);
  assert.equal(b.finance.profitAndLoss.netProfit, 9000);
  assert.equal(b.finance.invoices.overdue, 1);
  assert.equal(b.crm.pipeline.hot, 1);
  assert.equal(b.crm.followUpsDue.length, 1);
  assert.equal(b.marketing.contentDrafts, 1);
  assert.equal(b.workforce.total, 1);
  assert.equal(b.supply.lowStock.length, 1);
  assert.equal(b.counts.openTasks, 1);
  assert.equal(b.growth.status, 'recommendation_only');
  assert.ok(b.attention.some((a) => a.kind === 'approval'));
  assert.equal(b.claims.metaWhatsApp, 'skipped_by_owner');
  assert.equal(b.claims.revenueVerified, false);
});

test('briefing all combines businesses, default keeps legacy only', () => {
  assert.equal(buildBriefing(workspace, { businessId: 'all', at }).finance.summary.income, 10500);
  const d = buildBriefing(workspace, { at });
  assert.equal(d.businessId, 'default');
  assert.equal(d.finance.summary.income, 500);
  assert.equal(d.counts.projects, 1);
});

test('empty workspace briefing invents nothing', () => {
  const b = buildBriefing({}, { at });
  assert.equal(b.finance.summary.net, 0);
  assert.equal(b.growth.status, 'no_recorded_profit');
  assert.equal(b.attention.length, 0);
  assert.ok(b.lines.some((l) => l.includes('nothing urgent')));
});
