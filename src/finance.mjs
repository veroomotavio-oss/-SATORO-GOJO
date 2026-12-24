// Slice 7 — Finance / accounting. Pure logic only: no gateway, no network.
// Checklist: finance/accounting. Approved additions: M-Pesa/manual payment
// proof, deposit reconciliation, refunds/disputes, fraud checks on proof.
// Rule: figures come ONLY from recorded entries supplied by the caller.
// Empty input yields zeros/nulls labelled as such — never invented figures.

let counter = 0;
const makeId = (prefix, id) => id || `${prefix}-${Date.now()}-${++counter}`;
const nowIso = (at) => at || new Date().toISOString();
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const DEFAULT_CURRENCY = 'KES';
function requireText(v, f) { const s = String(v ?? '').trim(); if (!s) throw new TypeError(`${f} is required`); return s; }
function requirePositive(v, f) { const n = Number(v); if (!Number.isFinite(n) || n <= 0) throw new RangeError(`${f} must be a positive number`); return round2(n); }
function requireNonNegative(v, f) { const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new RangeError(`${f} must be a non-negative number`); return round2(n); }

// Compatible with existing workspace FinanceEntry {id,title,amount,kind,category,createdAt},
// extended with businessId/currency/source links for multi-business reporting.
export function createFinanceEntry(input = {}) {
  if (!['Income', 'Expense'].includes(input.kind)) throw new RangeError("kind must be 'Income' or 'Expense'");
  return {
    id: makeId('fin', input.id), title: requireText(input.title, 'title'),
    amount: requirePositive(input.amount, 'amount'), kind: input.kind,
    category: String(input.category || 'General').trim() || 'General',
    businessId: input.businessId || null, currency: input.currency || DEFAULT_CURRENCY,
    sourceType: input.sourceType || 'manual', sourceId: input.sourceId || null,
    reference: String(input.reference || '').trim(), reconciled: Boolean(input.reconciled),
    createdAt: nowIso(input.createdAt),
  };
}
const inRange = (e, from, to) => (!from || e.createdAt >= from) && (!to || e.createdAt <= to);
const scoped = (entries, { businessId, currency = DEFAULT_CURRENCY, from, to } = {}) =>
  (entries || []).filter((e) => (businessId === undefined || e.businessId === businessId) && (e.currency || DEFAULT_CURRENCY) === currency && inRange(e, from, to));

export function summarizeEntries(entries, opts = {}) {
  const list = scoped(entries, opts);
  const income = round2(list.filter((e) => e.kind === 'Income').reduce((s, e) => s + e.amount, 0));
  const expense = round2(list.filter((e) => e.kind === 'Expense').reduce((s, e) => s + e.amount, 0));
  return { currency: opts.currency || DEFAULT_CURRENCY, entryCount: list.length, income, expense, net: round2(income - expense), basedOnRecordedEntriesOnly: true };
}
export function cashflowByMonth(entries, opts = {}) {
  const months = {};
  for (const e of scoped(entries, opts)) {
    const month = String(e.createdAt).slice(0, 7);
    months[month] ||= { month, income: 0, expense: 0, net: 0 };
    if (e.kind === 'Income') months[month].income = round2(months[month].income + e.amount);
    else months[month].expense = round2(months[month].expense + e.amount);
    months[month].net = round2(months[month].income - months[month].expense);
  }
  let running = 0;
  return Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({ ...m, runningNet: (running = round2(running + m.net)) }));
}
export function profitAndLoss(entries, opts = {}) {
  const list = scoped(entries, opts);
  const byCategory = (kind) => {
    const out = {};
    for (const e of list.filter((x) => x.kind === kind)) out[e.category] = round2((out[e.category] || 0) + e.amount);
    return out;
  };
  const revenue = byCategory('Income'), costs = byCategory('Expense');
  const totalRevenue = round2(Object.values(revenue).reduce((s, n) => s + n, 0));
  const totalCosts = round2(Object.values(costs).reduce((s, n) => s + n, 0));
  const cogs = round2(costs['Cost of Goods'] || 0);
  return {
    currency: opts.currency || DEFAULT_CURRENCY, from: opts.from || null, to: opts.to || null,
    revenue, costs, totalRevenue, totalCosts, grossProfit: round2(totalRevenue - cogs),
    netProfit: round2(totalRevenue - totalCosts),
    netMarginPct: totalRevenue ? round2(((totalRevenue - totalCosts) / totalRevenue) * 100) : null,
    basedOnRecordedEntriesOnly: true,
  };
}
export function createBudget(input = {}) {
  return {
    id: makeId('budget', input.id), businessId: input.businessId || null,
    category: requireText(input.category, 'category'), period: requireText(input.period, 'period (YYYY-MM)'),
    limit: requirePositive(input.limit, 'limit'), currency: input.currency || DEFAULT_CURRENCY,
    createdAt: nowIso(input.createdAt),
  };
}
export function budgetVsActual(budget, entries) {
  const spent = round2(scoped(entries, { businessId: budget.businessId, currency: budget.currency })
    .filter((e) => e.kind === 'Expense' && e.category === budget.category && String(e.createdAt).slice(0, 7) === budget.period)
    .reduce((s, e) => s + e.amount, 0));
  return { budgetId: budget.id, category: budget.category, period: budget.period, limit: budget.limit, spent, remaining: round2(budget.limit - spent), overBudget: spent > budget.limit, usedPct: round2((spent / budget.limit) * 100) };
}
// Forecast = average of recorded months only, clearly labelled. No recorded
// months -> null forecast, not a made-up number.
export function forecastCashflow(entries, { monthsAhead = 3, ...opts } = {}) {
  const history = cashflowByMonth(entries, opts);
  if (!history.length) return { forecast: null, reason: 'No recorded entries to base a forecast on', recordedMonths: 0 };
  const avg = (key) => round2(history.reduce((s, m) => s + m[key], 0) / history.length);
  const monthly = { income: avg('income'), expense: avg('expense'), net: avg('net') };
  return {
    method: 'average_of_recorded_months', recordedMonths: history.length, monthlyAverage: monthly,
    forecast: Array.from({ length: monthsAhead }, (_, i) => ({ monthOffset: i + 1, ...monthly })),
    warning: 'Estimate from recorded history only; not a guarantee.',
  };
}

// --- Invoices lifecycle ---
export const INVOICE_STATUSES = ['Draft', 'Sent', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'];
export function createInvoice(input = {}) {
  if (!Array.isArray(input.items) || !input.items.length) throw new TypeError('Invoice needs at least one line item');
  const items = input.items.map((i) => {
    const quantity = Number(i.quantity ?? 1);
    if (!Number.isFinite(quantity) || quantity <= 0) throw new RangeError('Line quantity must be positive');
    const unitPrice = requireNonNegative(i.unitPrice, 'unitPrice');
    return { description: requireText(i.description, 'line description'), quantity, unitPrice, total: round2(quantity * unitPrice) };
  });
  const subtotal = round2(items.reduce((s, i) => s + i.total, 0));
  const taxRatePct = requireNonNegative(input.taxRatePct ?? 0, 'taxRatePct'); // owner-supplied; never assumed
  const tax = round2((subtotal * taxRatePct) / 100);
  return {
    id: makeId('invoice', input.id), businessId: input.businessId || null, customerId: input.customerId || null,
    orderId: input.orderId || null, currency: input.currency || DEFAULT_CURRENCY, items, subtotal,
    taxRatePct, tax, total: round2(subtotal + tax), amountPaid: 0, status: 'Draft',
    issuedAt: input.issuedAt || null, dueAt: input.dueAt || null, createdAt: nowIso(input.createdAt),
  };
}
export function transitionInvoice(invoice, status, { at } = {}) {
  const allowed = { Draft: ['Sent', 'Cancelled'], Sent: ['Partially Paid', 'Paid', 'Overdue', 'Cancelled'], 'Partially Paid': ['Paid', 'Overdue', 'Cancelled'], Overdue: ['Partially Paid', 'Paid', 'Cancelled'], Paid: [], Cancelled: [] };
  if (!(allowed[invoice.status] || []).includes(status)) throw new RangeError(`Invoice cannot move ${invoice.status} -> ${status}`);
  return { ...invoice, status, issuedAt: status === 'Sent' && !invoice.issuedAt ? nowIso(at) : invoice.issuedAt, updatedAt: nowIso(at) };
}
export function invoiceBalance(invoice) { return round2(Math.max(0, invoice.total - (invoice.amountPaid || 0))); }
export function recordInvoicePayment(invoice, payment) {
  if (['Draft', 'Cancelled', 'Paid'].includes(invoice.status)) throw new RangeError(`Cannot record payment on a ${invoice.status} invoice`);
  const amount = requirePositive(payment.amount, 'amount');
  const amountPaid = round2((invoice.amountPaid || 0) + amount);
  const status = amountPaid >= invoice.total ? 'Paid' : 'Partially Paid';
  return { ...invoice, amountPaid, status, overpaidBy: round2(Math.max(0, amountPaid - invoice.total)) };
}
export function markOverdueInvoices(invoices, { at } = {}) {
  const now = nowIso(at);
  return (invoices || []).map((inv) =>
    ['Sent', 'Partially Paid'].includes(inv.status) && inv.dueAt && inv.dueAt < now ? { ...inv, status: 'Overdue' } : inv);
}

// --- Payment records: M-Pesa / manual proof, reconciliation, refunds/disputes ---
export const PAYMENT_METHODS = ['M-Pesa', 'Bank Transfer', 'Cash', 'Card (manual record)', 'Other Manual'];
export function createPaymentRecord(input = {}) {
  return {
    id: makeId('payment', input.id), businessId: input.businessId || null, customerId: input.customerId || null,
    invoiceId: input.invoiceId || null, orderId: input.orderId || null,
    amount: requirePositive(input.amount, 'amount'), currency: input.currency || DEFAULT_CURRENCY,
    method: PAYMENT_METHODS.includes(input.method) ? input.method : 'Other Manual',
    // Manual proof only: reference/sender/file the owner recorded. This module
    // cannot verify with Safaricom/a bank — verification is an owner check.
    proof: {
      reference: String(input.proof?.reference || input.reference || '').trim().toUpperCase(),
      senderName: String(input.proof?.senderName || '').trim(),
      senderPhone: String(input.proof?.senderPhone || '').trim(),
      fileId: input.proof?.fileId || null, receivedAt: input.proof?.receivedAt || null,
    },
    status: 'Proof Pending', createdAt: nowIso(input.createdAt),
  };
}
export function verifyPaymentProof(payment, checks = {}) {
  const required = ['referenceMatchesStatement', 'amountMatches', 'senderMatchesCustomer', 'notPreviouslyUsed'];
  const missing = required.filter((k) => checks[k] !== true);
  const fraudFlags = [];
  if (!payment.proof?.reference) fraudFlags.push('No payment reference recorded');
  if (payment.method === 'M-Pesa' && !payment.proof?.senderPhone) fraudFlags.push('M-Pesa sender phone not recorded');
  if (checks.screenshotOnly === true) fraudFlags.push('Screenshot alone is not proof — confirm on statement/app');
  return {
    paymentId: payment.id, verified: missing.length === 0 && fraudFlags.length === 0,
    missingChecks: missing, fraudFlags,
    status: missing.length === 0 && fraudFlags.length === 0 ? 'Verified' : 'Proof Pending',
    note: 'Owner must confirm against the real M-Pesa/bank statement; this check only records that confirmation.',
  };
}
// Deposit reconciliation: expected vs actually received + duplicate-reference guard.
export function reconcileDeposit({ expectedAmount, payments = [], currency = DEFAULT_CURRENCY } = {}) {
  const expected = requirePositive(expectedAmount, 'expectedAmount');
  const seen = new Set(), duplicates = [];
  let received = 0;
  for (const p of payments) {
    if ((p.currency || DEFAULT_CURRENCY) !== currency) continue;
    const ref = String(p.proof?.reference || p.reference || '').trim().toUpperCase();
    if (ref && seen.has(ref)) { duplicates.push(ref); continue; } // never double-count a reference
    if (ref) seen.add(ref);
    received = round2(received + (p.amount || 0));
  }
  const difference = round2(received - expected);
  return {
    currency, expected, received, difference, duplicateReferences: duplicates,
    status: duplicates.length ? 'duplicate_reference_found' : difference === 0 ? 'matched' : difference < 0 ? 'short' : 'overpaid',
  };
}
export function createRefund(input = {}) {
  return {
    id: makeId('refund', input.id), paymentId: input.paymentId || null, customerId: input.customerId || null,
    businessId: input.businessId || null, amount: requirePositive(input.amount, 'amount'),
    currency: input.currency || DEFAULT_CURRENCY, reason: requireText(input.reason, 'reason'),
    status: 'Requested', createdAt: nowIso(input.createdAt),
  };
}
export function transitionRefund(refund, status, { approval = null, at } = {}) {
  const allowed = { Requested: ['Approved', 'Rejected'], Approved: ['Sent', 'Failed'], Rejected: [], Sent: [], Failed: ['Approved'] };
  if (!(allowed[refund.status] || []).includes(status)) throw new RangeError(`Refund cannot move ${refund.status} -> ${status}`);
  // Money out needs an Approved approval record (owner rule: no spend without approval).
  if (status === 'Sent' && (!approval || approval.status !== 'Approved')) {
    throw new RangeError('Refund cannot be marked Sent without an Approved approval record');
  }
  return { ...refund, status, updatedAt: nowIso(at) };
}
export function refundFinanceEntry(refund, input = {}) {
  if (refund.status !== 'Sent') throw new RangeError('Only a Sent refund becomes a finance entry');
  return createFinanceEntry({ id: input.id, title: `Refund ${refund.id}`, amount: refund.amount, kind: 'Expense', category: 'Refunds', businessId: refund.businessId, currency: refund.currency, sourceType: 'refund', sourceId: refund.id, createdAt: input.createdAt });
}
export function createDispute(input = {}) {
  return {
    id: makeId('dispute', input.id), paymentId: input.paymentId || null, customerId: input.customerId || null,
    businessId: input.businessId || null, amount: requirePositive(input.amount, 'amount'),
    currency: input.currency || DEFAULT_CURRENCY, reason: requireText(input.reason, 'reason'),
    status: 'Open', evidenceFileIds: Array.isArray(input.evidenceFileIds) ? [...input.evidenceFileIds] : [],
    createdAt: nowIso(input.createdAt),
  };
}
export function transitionDispute(dispute, status, { at } = {}) {
  const allowed = { Open: ['Under Review', 'Resolved Customer', 'Resolved Business', 'Withdrawn'], 'Under Review': ['Resolved Customer', 'Resolved Business', 'Withdrawn'], 'Resolved Customer': [], 'Resolved Business': [], Withdrawn: [] };
  if (!(allowed[dispute.status] || []).includes(status)) throw new RangeError(`Dispute cannot move ${dispute.status} -> ${status}`);
  return { ...dispute, status, updatedAt: nowIso(at) };
}

// Bookkeeping reconciliation: recorded entries vs owner-supplied statement
// lines, matched on reference first, then exact amount+kind within date window.
export function reconcileBookkeeping(entries, statementLines, { windowDays = 3 } = {}) {
  const unmatchedStatement = [...(statementLines || [])];
  const matched = [], unmatchedEntries = [];
  for (const e of entries || []) {
    let idx = e.reference ? unmatchedStatement.findIndex((s) => String(s.reference || '').trim().toUpperCase() === String(e.reference).trim().toUpperCase()) : -1;
    if (idx < 0) idx = unmatchedStatement.findIndex((s) =>
      round2(Math.abs(s.amount)) === e.amount && (s.amount >= 0 ? 'Income' : 'Expense') === e.kind &&
      Math.abs(new Date(s.date) - new Date(e.createdAt)) <= windowDays * 86400000);
    if (idx >= 0) matched.push({ entryId: e.id, statementReference: unmatchedStatement.splice(idx, 1)[0].reference || null });
    else unmatchedEntries.push(e.id);
  }
  return { matched, unmatchedEntryIds: unmatchedEntries, unmatchedStatementLines: unmatchedStatement, reconciled: unmatchedEntries.length === 0 && unmatchedStatement.length === 0 };
}

export function businessReport(entries, businessId, opts = {}) {
  return { businessId, summary: summarizeEntries(entries, { ...opts, businessId }), profitAndLoss: profitAndLoss(entries, { ...opts, businessId }), cashflow: cashflowByMonth(entries, { ...opts, businessId }) };
}
export function combinedReport(entries, opts = {}) {
  const ids = [...new Set((entries || []).map((e) => e.businessId ?? null))];
  return {
    currency: opts.currency || DEFAULT_CURRENCY,
    combined: summarizeEntries(entries, opts),
    perBusiness: ids.map((id) => ({ businessId: id, ...summarizeEntries(entries, { ...opts, businessId: id }) })),
  };
}
// Available / reinvestment funds from recorded net minus owner-set reserves
// and known commitments. No reserve is assumed.
export function availableFunds(entries, { reserve = 0, commitments = 0, ...opts } = {}) {
  const { net, income, expense, currency } = summarizeEntries(entries, opts);
  const reserved = requireNonNegative(reserve, 'reserve'), committed = requireNonNegative(commitments, 'commitments');
  const available = round2(net - reserved - committed);
  return { currency, recordedIncome: income, recordedExpense: expense, recordedNet: net, reserve: reserved, commitments: committed, availableForReinvestment: Math.max(0, available), shortfall: round2(Math.min(0, available)) };
}
