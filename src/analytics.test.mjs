import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySource, computeBusinessMetrics, computeCombinedMetrics, detectSignals, buildScheduledReport, nextReportDue } from './analytics.mjs';

const finance = [
  { id: 'f1', title: 'Sale', amount: 1000, kind: 'Income', category: 'Sales', createdAt: '2026-12-20T00:00:00Z', businessId: 'b1' },
  { id: 'f2', title: 'Rent share', amount: 400, kind: 'Expense', category: 'Ops', createdAt: '2026-12-21T00:00:00Z', businessId: 'b1' },
  { id: 'f3', title: 'Other business', amount: 9999, kind: 'Income', category: 'Sales', createdAt: '2026-12-21T00:00:00Z', businessId: 'b2' },
  { id: 'f4', title: 'Broken', amount: -5, kind: 'Income', category: 'Sales', createdAt: '2026-12-21T00:00:00Z', businessId: 'b1' },
];

test('metrics come only from real records of that business', () => {
  const m = computeBusinessMetrics({
    businessId: 'b1', financeEntries: finance,
    orders: [{ id: 'o1', amount: 1000, status: 'paid', businessId: 'b1' }, { id: 'o2', amount: 500, status: 'pending', businessId: 'b1' }],
    customers: [
      { id: 'c1', stage: 'Lead', businessId: 'b1' }, { id: 'c2', stage: 'Customer', businessId: 'b1' },
      { id: 'c3', stage: 'Archived', businessId: 'b1' },
    ],
  });
  assert.equal(m.revenue, 1000); // b2 income and broken entry excluded
  assert.equal(m.expenses, 400);
  assert.equal(m.profit, 600);
  assert.equal(m.orders, 2);
  assert.equal(m.completedOrders, 1);
  assert.equal(m.orderValue, 1000); // separate from revenue, no double count
  assert.equal(m.leads, 1); assert.equal(m.customers, 1);
  assert.equal(m.conversionRate, 0.5);
  assert.equal(m.recordCounts.skippedFinanceEntries, 1);
  assert.equal(m.sourceLabel, 'manual');
  assert.ok(m.evidenceRefs.includes('f1'));
});

test('empty records produce zeros/null, never invented figures', () => {
  const m = computeBusinessMetrics({ businessId: 'b1' });
  assert.equal(m.hasData, false);
  assert.equal(m.revenue, 0);
  assert.equal(m.conversionRate, null);
  const findings = detectSignals({ metrics: m, targets: { revenue: 100 } });
  assert.equal(findings[0].code, 'no_data');
});

test('verified label requires explicit evidence', () => {
  assert.equal(classifySource({ source: 'bank' }), 'manual');
  assert.equal(classifySource({ source: 'bank', evidenceRef: 'stmt-1' }), 'verified');
  assert.equal(classifySource({ sourceVerified: true, evidenceRef: 'x' }), 'verified');
  assert.equal(classifySource({}), 'manual');
  const m = computeBusinessMetrics({ financeEntries: [
    { id: 'a', amount: 10, kind: 'Income', source: 'payment_provider', evidenceRef: 'txn-1' },
    { id: 'b', amount: 5, kind: 'Expense' },
  ] });
  assert.equal(m.sourceLabel, 'mixed');
  assert.deepEqual(m.sourceBreakdown, { manual: 1, verified: 1 });
});

test('period filtering excludes out-of-period entries', () => {
  const m = computeBusinessMetrics({ businessId: 'b1', financeEntries: finance, period: { from: '2026-12-21T00:00:00Z' } });
  assert.equal(m.revenue, 0);
  assert.equal(m.expenses, 400);
});

test('combined metrics sum per-business parts', () => {
  const { perBusiness, combined } = computeCombinedMetrics([
    { businessId: 'b1', financeEntries: finance, customers: [{ id: 'c1', stage: 'Customer', businessId: 'b1' }] },
    { businessId: 'b2', financeEntries: finance, customers: [{ id: 'c2', stage: 'Lead', businessId: 'b2' }] },
  ]);
  assert.equal(perBusiness.length, 2);
  assert.equal(combined.revenue, 1000 + 9999);
  assert.equal(combined.conversionRate, 0.5);
});

test('signals detect problems, opportunities and missed targets with evidence', () => {
  const m = computeBusinessMetrics({
    businessId: 'b1',
    financeEntries: [
      { id: 'f1', amount: 100, kind: 'Income', businessId: 'b1' },
      { id: 'f2', amount: 300, kind: 'Expense', businessId: 'b1' },
    ],
    customers: [{ id: 'c1', stage: 'Lead', businessId: 'b1' }],
  });
  const findings = detectSignals({ metrics: m, targets: { revenue: 500, profit: 0 } });
  const codes = findings.map((f) => f.code);
  assert.ok(codes.includes('negative_profit'));
  assert.ok(codes.includes('leads_not_converting'));
  assert.ok(codes.includes('target_missed_revenue'));
  assert.ok(findings.every((f) => f.evidenceRefs.includes('f1')));
});

test('scheduled report assembles evidence and does not claim delivery', () => {
  const m = computeBusinessMetrics({ businessId: 'b1', financeEntries: finance });
  const report = buildScheduledReport({ cadence: 'weekly', metrics: m, findings: detectSignals({ metrics: m }), generatedAt: '2026-12-24T00:00:00Z' });
  assert.equal(report.deliveryStatus, 'not_sent');
  assert.equal(report.nextDueAt, '2026-12-31T00:00:00.000Z');
  assert.ok(report.evidenceRefs.includes('f1'));
  assert.match(report.disclaimer, /manually recorded/);
  assert.equal(nextReportDue('daily', '2026-12-24T00:00:00Z'), '2026-12-25T00:00:00.000Z');
  assert.throws(() => buildScheduledReport({ cadence: 'hourly', metrics: m }), TypeError);
});
