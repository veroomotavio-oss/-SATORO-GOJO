import test from 'node:test';
import assert from 'node:assert/strict';
import * as fin from './finance.mjs';

const entries = [
  fin.createFinanceEntry({ id: 'e1', title: 'Sale', amount: 10000, kind: 'Income', category: 'Sales', businessId: 'orvanta', createdAt: '2026-12-01' }),
  fin.createFinanceEntry({ id: 'e2', title: 'Data', amount: 1000, kind: 'Expense', category: 'Operations', businessId: 'orvanta', createdAt: '2026-12-02' }),
  fin.createFinanceEntry({ id: 'e3', title: 'Clips sale', amount: 7500, kind: 'Income', category: 'Sales', businessId: 'clips', createdAt: '2027-01-05' }),
];
test('summary/P&L/cashflow from recorded entries only, KES default', () => {
  assert.equal(entries[0].currency, 'KES');
  const s = fin.summarizeEntries(entries); assert.deepEqual([s.income, s.expense, s.net], [17500, 1000, 16500]);
  assert.equal(fin.summarizeEntries([]).net, 0);
  const pl = fin.profitAndLoss(entries, { businessId: 'orvanta' });
  assert.equal(pl.netProfit, 9000); assert.equal(pl.netMarginPct, 90);
  const cf = fin.cashflowByMonth(entries); assert.equal(cf.length, 2); assert.equal(cf[1].runningNet, 16500);
});
test('budget vs actual + forecast labelled, null without history', () => {
  const b = fin.createBudget({ category: 'Operations', period: '2026-12', limit: 800, businessId: 'orvanta' });
  const v = fin.budgetVsActual(b, entries); assert.equal(v.spent, 1000); assert.equal(v.overBudget, true);
  assert.equal(fin.forecastCashflow([]).forecast, null);
  const f = fin.forecastCashflow(entries); assert.equal(f.method, 'average_of_recorded_months'); assert.equal(f.recordedMonths, 2);
});
test('invoice lifecycle, payments, overdue, no assumed tax', () => {
  let inv = fin.createInvoice({ id: 'inv1', items: [{ description: 'Setup', quantity: 1, unitPrice: 12500 }], dueAt: '2026-12-10' });
  assert.equal(inv.tax, 0); assert.equal(inv.total, 12500);
  assert.throws(() => fin.recordInvoicePayment(inv, { amount: 1 }), /Draft/);
  inv = fin.transitionInvoice(inv, 'Sent');
  inv = fin.recordInvoicePayment(inv, { amount: 6250 });
  assert.equal(inv.status, 'Partially Paid'); assert.equal(fin.invoiceBalance(inv), 6250);
  assert.equal(fin.markOverdueInvoices([inv], { at: '2026-12-24' })[0].status, 'Overdue');
  assert.equal(fin.recordInvoicePayment(inv, { amount: 6250 }).status, 'Paid');
});
test('M-Pesa proof verification + deposit reconciliation incl duplicates', () => {
  const p = fin.createPaymentRecord({ id: 'p1', amount: 3750, method: 'M-Pesa', proof: { reference: 'qax123', senderPhone: '0700' } });
  assert.equal(p.proof.reference, 'QAX123');
  assert.equal(fin.verifyPaymentProof(p, { referenceMatchesStatement: true, amountMatches: true, senderMatchesCustomer: true, notPreviouslyUsed: true }).verified, true);
  assert.equal(fin.verifyPaymentProof(p, { screenshotOnly: true }).verified, false);
  const dup = fin.reconcileDeposit({ expectedAmount: 3750, payments: [p, { ...p, id: 'p2' }] });
  assert.equal(dup.received, 3750); assert.equal(dup.status, 'duplicate_reference_found');
  assert.equal(fin.reconcileDeposit({ expectedAmount: 5000, payments: [p] }).status, 'short');
  assert.equal(fin.reconcileDeposit({ expectedAmount: 3750, payments: [p] }).status, 'matched');
});
test('refund needs approval to send; dispute lifecycle; refund entry', () => {
  let r = fin.createRefund({ id: 'r1', amount: 1000, reason: 'Service not delivered' });
  r = fin.transitionRefund(r, 'Approved');
  assert.throws(() => fin.transitionRefund(r, 'Sent'), /Approved approval/);
  r = fin.transitionRefund(r, 'Sent', { approval: { status: 'Approved' } });
  assert.equal(fin.refundFinanceEntry(r).kind, 'Expense');
  let d = fin.createDispute({ amount: 1000, reason: 'Chargeback' });
  d = fin.transitionDispute(fin.transitionDispute(d, 'Under Review'), 'Resolved Business');
  assert.equal(d.status, 'Resolved Business');
});
test('bookkeeping reconciliation, per-business + combined, available funds', () => {
  const rec = fin.reconcileBookkeeping(
    [{ id: 'e1', amount: 10000, kind: 'Income', reference: 'QAX123', createdAt: '2026-12-01' }, { id: 'e2', amount: 500, kind: 'Expense', reference: '', createdAt: '2026-12-02' }],
    [{ amount: 10000, reference: 'qax123', date: '2026-12-01' }, { amount: -500, reference: '', date: '2026-12-03' }]);
  assert.equal(rec.reconciled, true); assert.equal(rec.matched.length, 2);
  const combined = fin.combinedReport(entries);
  assert.equal(combined.combined.net, 16500); assert.equal(combined.perBusiness.length, 2);
  assert.equal(fin.businessReport(entries, 'clips').summary.net, 7500);
  const avail = fin.availableFunds(entries, { reserve: 5000, commitments: 1500 });
  assert.equal(avail.availableForReinvestment, 10000);
});
