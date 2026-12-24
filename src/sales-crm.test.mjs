import test from 'node:test';
import assert from 'node:assert/strict';
import * as crm from './sales-crm.mjs';

test('first DM: Satoro, permission ask, no demo link first', () => {
  const m = crm.firstDm({ businessName: 'Glow Salon', businessType: 'salon' });
  assert.match(m, /I’m Satoro from Orvanta/); assert.match(m, /Can I send you a free demo/);
  assert.doesNotMatch(m, /https?:\/\//);
  assert.match(crm.firstDm({ businessName: 'T', offer: 'Orvanta Clips' }), /Kenyan creators/);
  assert.match(crm.followUpDm({ businessName: 'Glow' }), /free demo/);
  assert.match(crm.depositDm({ businessName: 'Glow', packageName: 'Setup', amountKes: 3750 }), /KES 3,750/);
});
test('queue import + pipeline summary + daily limits preserved', () => {
  const rows = crm.parseQueueImport('Ritz | @ritz | salon | Kisumu | Website | High\n# c');
  assert.equal(rows[0].instagramHandle, 'ritz'); assert.equal(crm.DAILY_LIMITS.newDmConversations, 20);
  const s = crm.pipelineSummary([{ stage: 'Hot Lead' }, { stage: 'Deposit Pending', depositAmountKes: 3750 }, { stage: 'Client', depositReceivedKes: 6250 }]);
  assert.equal(s.hot, 1); assert.equal(s.depositPendingKes, 3750); assert.equal(s.depositsReceivedKes, 6250);
});
test('lead lifecycle, history, customer shape', () => {
  const lead = crm.createLead({ id: 'l1', name: 'Glow', contact: '0700', stage: 'Queued' });
  const moved = crm.transitionLead(lead, 'Client', { at: '2026-12-24T00:00:00Z' });
  assert.equal(moved.history.length, 2); assert.equal(crm.leadToCustomer(moved).stage, 'Customer');
  assert.throws(() => crm.createLead({ name: 'x', stage: 'Nope' }), /Unknown pipeline stage/);
});
test('enquiry -> quotation -> order -> payment links finance entry', () => {
  assert.equal(crm.createEnquiry({ subject: 'Price?' }).status, 'Open');
  let q = crm.createQuotation({ id: 'q1', customerId: 'c1', items: [{ description: 'Setup', quantity: 2, unitPrice: 5000 }], discount: 1000 });
  assert.equal(q.total, 9000);
  assert.throws(() => crm.orderFromQuotation(q), /Accepted/);
  q = crm.transitionQuotation(crm.transitionQuotation(q, 'Sent'), 'Accepted');
  const order = crm.orderFromQuotation(q, { id: 'o1' });
  const { order: paid, payment, financeEntry } = crm.recordSalePayment(order, { amount: 4500, method: 'M-Pesa', reference: 'ABC123' });
  assert.equal(paid.status, 'Partially Paid'); assert.equal(payment.status, 'Proof Pending');
  assert.equal(financeEntry.kind, 'Income'); assert.equal(financeEntry.sourceId, payment.id); assert.equal(financeEntry.orderId, 'o1');
});
test('conversion, history, retention, satisfaction, segmentation', () => {
  const leads = [{ stage: 'Client' }, { stage: 'Quoted' }, { stage: 'New Lead' }, { stage: 'Lost' }];
  const r = crm.conversionRates(leads); assert.equal(r.won, 1); assert.equal(r.leadToWonPct, 25);
  const orders = [{ id: 'o1', customerId: 'c1', total: 100, amountPaid: 100, currency: 'KES', status: 'Paid', createdAt: '2026-01-01' },
                  { id: 'o2', customerId: 'c1', total: 50, amountPaid: 0, currency: 'KES', status: 'Pending', createdAt: '2026-01-02' }];
  const h = crm.customerHistory('c1', { orders, payments: [{ id: 'p1', customerId: 'c1', amount: 100, currency: 'KES', method: 'M-Pesa', createdAt: '2026-01-01' }] });
  assert.equal(h.totalPaid, 100); assert.equal(h.outstanding, 50);
  assert.equal(crm.retentionAnalytics(orders, { at: '2026-12-24' }).repeatRatePct, 100);
  assert.equal(crm.satisfactionSummary([{ rating: 5 }, { rating: 1 }]).averageRating, 3);
  assert.equal(crm.satisfactionSummary([]).averageRating, null);
  const seg = crm.segmentCustomers([{ id: 'c1', stage: 'Customer', town: 'Nakuru', tags: ['salon'] }], { payments: [{ customerId: 'c1', amount: 20000 }] });
  assert.deepEqual(seg.highValue, ['c1']); assert.equal(seg.byTown.Nakuru, 1);
});
test('reminders + automation queue blocked without approval / over limit', () => {
  const leads = [{ id: 'l1', name: 'A', stage: 'Follow-Up', nextFollowUpAt: '2026-12-20T00:00:00Z' }, { id: 'l2', name: 'B', stage: 'Client', nextFollowUpAt: '2026-12-20T00:00:00Z' }];
  const rem = crm.followUpReminders(leads, { at: '2026-12-24T00:00:00Z' });
  assert.equal(rem.length, 1); assert.equal(rem[0].overdue, true);
  assert.equal(crm.queueAutomation({ action: 'new_dm' }).status, 'Blocked');
  assert.equal(crm.queueAutomation({ action: 'new_dm' }, { approval: { status: 'Approved' }, sentToday: 20 }).status, 'Blocked');
  assert.equal(crm.queueAutomation({ action: 'new_dm' }, { approval: { status: 'Approved' }, sentToday: 3 }).status, 'Ready');
});
test('support triage escalates billing; integration not connected unless official; portal is view-only', () => {
  const t = crm.triageSupport(crm.createSupportEnquiry({ subject: 'Refund my M-Pesa deposit', message: 'paid yesterday' }));
  assert.equal(t.category, 'Billing'); assert.equal(t.humanHandoff, true); assert.equal(t.status, 'Escalated');
  assert.equal(crm.integrationStatus('WhatsApp').status, 'not_connected');
  assert.equal(crm.integrationStatus('WhatsApp', { official: true, verifiedAt: '2026-12-24', accountId: 'a1' }).status, 'connected');
  const portal = crm.customerPortalView('c1', { orders: [{ customerId: 'c1', total: 10, amountPaid: 0 }, { customerId: 'c2', total: 99, amountPaid: 0 }] });
  assert.equal(portal.orders.length, 1); assert.equal(portal.outstanding, 10);
});
