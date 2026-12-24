// Slice 6 — Sales / CRM / retention. Pure logic only: no sending, no network.
// Checklist: sales/customer management + CRM/retention. Approved additions used here:
// calendar/reminders, email support triage, customer portal spec, human handoff.
// WhatsApp/email are reported NOT connected unless an official, verified
// integration record is supplied by the owner. Nothing here sends a message.

let counter = 0;
const makeId = (prefix, id) => id || `${prefix}-${Date.now()}-${++counter}`;
const nowIso = (at) => at || new Date().toISOString();
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function requireText(value, field) {
  const v = String(value ?? '').trim();
  if (!v) throw new TypeError(`${field} is required`);
  return v;
}
function requireAmount(value, field) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`${field} must be a non-negative number`);
  return round2(n);
}

// --- Orvanta outreach (adapted from prepared orvanta-crm; Satoro templates,
//     no demo link in first DM, daily limits preserved) ---
export const ORVANTA_STAGES = ['Queued', 'DM Sent', 'Replied', 'Hot Lead', 'Demo Sent', 'Deposit Pending', 'Client', 'Follow-Up', 'Lost'];
export const CRM_OFFERS = ['AI Replies & Bookings', 'Website', 'Orvanta Clips', 'WhatsApp Setup', 'Lead Generation'];
export const DAILY_LIMITS = { newDmConversations: 20, follows: 10 };

export function firstDm({ businessName, businessType = 'business', offer = 'AI Replies & Bookings' } = {}) {
  const name = String(businessName || '').trim() || 'there';
  const type = String(businessType || 'business').trim();
  if (offer === 'Orvanta Clips') return `Hi ${name}, I’m Satoro from Orvanta. We turn one business video into different short versions and get Kenyan creators to post them, so more people see your offer. Can I send you a free example made for your ${type}?`;
  if (offer === 'Website') return `Hi ${name}, I’m Satoro from Orvanta. We build websites for businesses with WhatsApp booking, so customers can see your services and book fast. Can I send you a free demo preview made for your ${type}?`;
  if (offer === 'WhatsApp Setup') return `Hi ${name}, I’m Satoro from Orvanta. We set up WhatsApp Business replies, catalogue and booking messages so customers get answers fast even when you are busy. Can I send you a free demo made for your ${type}?`;
  return `Hi ${name}, I’m Satoro from Orvanta. We help businesses reply customers fast on WhatsApp and take bookings even when busy. Can I send you a free demo made for your ${type}?`;
}
export function followUpDm({ businessName } = {}) {
  const name = String(businessName || '').trim() || 'there';
  return `Hi ${name}, Satoro from Orvanta again. Just checking if you want me to send the free demo for your business? No payment needed to see it.`;
}
export function depositDm({ businessName, packageName, amountKes } = {}) {
  const name = String(businessName || '').trim() || 'there';
  return `Hi ${name}, Satoro from Orvanta. To start ${packageName}, deposit is KES ${Number(amountKes).toLocaleString('en-KE')} first, then we build/set up and show you progress. Send payment proof here once done and we begin immediately.`;
}
// Queue import: JSON array, or pipe lines
// businessName | instagramHandle | businessType | town | offer | priority
export function parseQueueImport(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Queue JSON must be an array');
    return parsed.map(normalizeQueueRow).filter(Boolean);
  }
  return raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).filter((l) => !l.startsWith('#')).map((line) => {
    const [businessName, instagramHandle = '', businessType = 'business', town = '', offer = 'AI Replies & Bookings', priority = 'Medium'] = line.split('|').map((s) => s.trim());
    return normalizeQueueRow({ businessName, instagramHandle, businessType, town, offer, priority });
  }).filter(Boolean);
}
function normalizeQueueRow(row) {
  if (!row || !String(row.businessName || '').trim()) return null;
  return {
    businessName: String(row.businessName).trim(),
    instagramHandle: String(row.instagramHandle || '').trim().replace(/^@/, ''),
    businessType: String(row.businessType || 'business').trim(),
    town: String(row.town || '').trim(),
    offer: CRM_OFFERS.includes(row.offer) ? row.offer : 'AI Replies & Bookings',
    priority: ['Low', 'Medium', 'High'].includes(row.priority) ? row.priority : 'Medium',
  };
}
export function pipelineSummary(leads, at) {
  const byStage = Object.fromEntries(ORVANTA_STAGES.map((s) => [s, 0]));
  let depositPendingKes = 0, depositsReceivedKes = 0, dueFollowUps = 0;
  const now = at ? new Date(at).getTime() : Date.now();
  for (const lead of leads || []) {
    if (byStage[lead.stage] !== undefined) byStage[lead.stage] += 1;
    if (lead.stage === 'Deposit Pending') depositPendingKes += Number(lead.depositAmountKes) || 0;
    depositsReceivedKes += Number(lead.depositReceivedKes) || 0;
    if (lead.nextFollowUpAt && new Date(lead.nextFollowUpAt).getTime() <= now && !['Client', 'Lost'].includes(lead.stage)) dueFollowUps += 1;
  }
  return { total: (leads || []).length, byStage, hot: byStage['Hot Lead'], depositPendingKes: round2(depositPendingKes), depositsReceivedKes: round2(depositsReceivedKes), dueFollowUps };
}
export function nextFollowUpDate(fromIso, days = 3) {
  const d = new Date(fromIso || Date.now());
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

// --- General sales pipeline ---
export const PIPELINE_STAGES = ['New Lead', 'Contacted', 'Qualified', 'Enquiry', 'Quoted', 'Negotiation', 'Won', 'Lost', 'Customer', 'Archived'];
export const LEAD_SOURCES = ['Instagram DM', 'WhatsApp', 'Email', 'Website Form', 'Referral', 'In Person', 'Other'];
export const SUPPORT_STATUSES = ['Open', 'Triaged', 'Waiting Customer', 'Escalated', 'Resolved', 'Closed'];

export function createLead(input = {}) {
  const stage = input.stage || 'New Lead';
  if (!PIPELINE_STAGES.includes(stage) && !ORVANTA_STAGES.includes(stage)) throw new RangeError(`Unknown pipeline stage: ${stage}`);
  const createdAt = nowIso(input.createdAt);
  return {
    id: makeId('lead', input.id), businessId: input.businessId || null,
    name: requireText(input.name ?? input.businessName, 'name'),
    contact: String(input.contact || '').trim(), instagramHandle: String(input.instagramHandle || '').trim().replace(/^@/, ''),
    businessType: String(input.businessType || '').trim(), town: String(input.town || '').trim(),
    source: LEAD_SOURCES.includes(input.source) ? input.source : 'Other',
    offer: input.offer || null, stage, priority: ['Low', 'Medium', 'High'].includes(input.priority) ? input.priority : 'Medium',
    tags: Array.isArray(input.tags) ? [...input.tags] : [], notes: String(input.notes || ''),
    depositAmountKes: round2(input.depositAmountKes || 0), depositReceivedKes: round2(input.depositReceivedKes || 0),
    nextFollowUpAt: input.nextFollowUpAt || null, customerId: input.customerId || null,
    history: [{ at: createdAt, type: 'created', stage }], createdAt, updatedAt: createdAt,
  };
}
export function transitionLead(lead, stage, { at, note } = {}) {
  if (!PIPELINE_STAGES.includes(stage) && !ORVANTA_STAGES.includes(stage)) throw new RangeError(`Unknown pipeline stage: ${stage}`);
  const when = nowIso(at);
  return { ...lead, stage, updatedAt: when, history: [...(lead.history || []), { at: when, type: 'stage', from: lead.stage, to: stage, note: note || '' }] };
}
// Shape compatible with existing workspace Customer {id,name,contact,notes,stage,createdAt}
export function leadToCustomer(lead) {
  const stage = ['Won', 'Customer', 'Client'].includes(lead.stage) ? 'Customer' : lead.stage === 'Archived' ? 'Archived' : 'Lead';
  return { id: lead.customerId || lead.id, name: lead.name, contact: lead.contact || (lead.instagramHandle ? `@${lead.instagramHandle}` : ''), notes: lead.notes || '', stage, createdAt: lead.createdAt };
}

export function createEnquiry(input = {}) {
  return {
    id: makeId('enquiry', input.id), businessId: input.businessId || null,
    customerId: input.customerId || null, leadId: input.leadId || null,
    channel: LEAD_SOURCES.includes(input.channel) ? input.channel : 'Other',
    subject: requireText(input.subject, 'subject'), message: String(input.message || ''),
    status: 'Open', createdAt: nowIso(input.createdAt),
  };
}

function lineTotals(items) {
  if (!Array.isArray(items) || items.length === 0) throw new TypeError('At least one line item is required');
  const lines = items.map((i) => {
    const quantity = Number(i.quantity ?? 1);
    if (!Number.isFinite(quantity) || quantity <= 0) throw new RangeError('Line quantity must be positive');
    const unitPrice = requireAmount(i.unitPrice, 'unitPrice');
    return { description: requireText(i.description, 'line description'), quantity, unitPrice, total: round2(quantity * unitPrice) };
  });
  return { lines, subtotal: round2(lines.reduce((s, l) => s + l.total, 0)) };
}
export function createQuotation(input = {}) {
  const { lines, subtotal } = lineTotals(input.items);
  const discount = requireAmount(input.discount ?? 0, 'discount');
  if (discount > subtotal) throw new RangeError('Discount cannot exceed subtotal');
  return {
    id: makeId('quote', input.id), businessId: input.businessId || null, customerId: input.customerId || null, leadId: input.leadId || null,
    currency: input.currency || 'KES', items: lines, subtotal, discount, total: round2(subtotal - discount),
    status: 'Draft', validUntil: input.validUntil || null, createdAt: nowIso(input.createdAt),
  };
}
export function transitionQuotation(quote, status, { at } = {}) {
  const allowed = { Draft: ['Sent', 'Cancelled'], Sent: ['Accepted', 'Declined', 'Expired', 'Cancelled'], Accepted: [], Declined: [], Expired: [], Cancelled: [] };
  if (!(allowed[quote.status] || []).includes(status)) throw new RangeError(`Quotation cannot move ${quote.status} -> ${status}`);
  return { ...quote, status, updatedAt: nowIso(at) };
}
export function createOrder(input = {}) {
  const { lines, subtotal } = lineTotals(input.items);
  const discount = requireAmount(input.discount ?? 0, 'discount');
  if (discount > subtotal) throw new RangeError('Discount cannot exceed subtotal');
  return {
    id: makeId('order', input.id), businessId: input.businessId || null, customerId: input.customerId || null,
    quotationId: input.quotationId || null, currency: input.currency || 'KES', items: lines, subtotal, discount,
    total: round2(subtotal - discount), amountPaid: 0, status: 'Pending', createdAt: nowIso(input.createdAt),
  };
}
export function orderFromQuotation(quote, input = {}) {
  if (quote.status !== 'Accepted') throw new RangeError('Only an Accepted quotation can become an order');
  return createOrder({ ...input, businessId: quote.businessId, customerId: quote.customerId, quotationId: quote.id, currency: quote.currency, items: quote.items, discount: quote.discount });
}
// Records a sale payment and links it to finance (slice 7 entry shape,
// compatible with existing workspace FinanceEntry).
export function recordSalePayment(order, input = {}) {
  const amount = requireAmount(input.amount, 'amount');
  if (amount === 0) throw new RangeError('Payment amount must be positive');
  const amountPaid = round2((order.amountPaid || 0) + amount);
  const updatedOrder = { ...order, amountPaid, status: amountPaid >= order.total ? 'Paid' : 'Partially Paid' };
  const payment = {
    id: makeId('payment', input.id), orderId: order.id, customerId: order.customerId, businessId: order.businessId,
    amount, currency: order.currency || 'KES', method: input.method || 'Manual',
    reference: String(input.reference || '').trim(), proofFileId: input.proofFileId || null,
    status: input.verified ? 'Verified' : 'Proof Pending', createdAt: nowIso(input.createdAt),
  };
  const financeEntry = {
    id: makeId('fin', input.financeEntryId), title: `Sale payment ${order.id}`, amount, kind: 'Income',
    category: input.category || 'Sales', businessId: order.businessId, currency: payment.currency,
    sourceType: 'sale_payment', sourceId: payment.id, orderId: order.id, customerId: order.customerId,
    reference: payment.reference, createdAt: payment.createdAt,
  };
  return { order: updatedOrder, payment, financeEntry };
}

export function conversionRates(leads) {
  const list = leads || [];
  const count = (stages) => list.filter((l) => stages.includes(l.stage)).length;
  const contacted = count(['Contacted', 'Qualified', 'Enquiry', 'Quoted', 'Negotiation', 'Won', 'Customer', 'DM Sent', 'Replied', 'Hot Lead', 'Demo Sent', 'Deposit Pending', 'Client', 'Follow-Up']);
  const quoted = count(['Quoted', 'Negotiation', 'Won', 'Customer', 'Deposit Pending', 'Client']);
  const won = count(['Won', 'Customer', 'Client']);
  const rate = (a, b) => (b === 0 ? null : round2((a / b) * 100));
  return { total: list.length, contacted, quoted, won, lost: count(['Lost']), leadToContactedPct: rate(contacted, list.length), leadToQuotePct: rate(quoted, list.length), leadToWonPct: rate(won, list.length), quoteToWonPct: rate(won, quoted) };
}

export function customerHistory(customerId, { leads = [], enquiries = [], quotations = [], orders = [], payments = [], support = [], feedback = [] } = {}) {
  const mine = (rows) => rows.filter((r) => r.customerId === customerId || r.id === customerId);
  const myOrders = mine(orders), myPayments = mine(payments);
  const timeline = [
    ...mine(leads).map((r) => ({ at: r.createdAt, type: 'lead', id: r.id, summary: `${r.name} (${r.stage})` })),
    ...mine(enquiries).map((r) => ({ at: r.createdAt, type: 'enquiry', id: r.id, summary: r.subject })),
    ...mine(quotations).map((r) => ({ at: r.createdAt, type: 'quotation', id: r.id, summary: `${r.currency} ${r.total} ${r.status}` })),
    ...myOrders.map((r) => ({ at: r.createdAt, type: 'order', id: r.id, summary: `${r.currency} ${r.total} ${r.status}` })),
    ...myPayments.map((r) => ({ at: r.createdAt, type: 'payment', id: r.id, summary: `${r.currency} ${r.amount} ${r.method}` })),
    ...mine(support).map((r) => ({ at: r.createdAt, type: 'support', id: r.id, summary: r.subject })),
    ...mine(feedback).map((r) => ({ at: r.createdAt, type: 'feedback', id: r.id, summary: `Rating ${r.rating}/5` })),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return {
    customerId, timeline, orderCount: myOrders.length,
    totalOrdered: round2(myOrders.reduce((s, o) => s + (o.total || 0), 0)),
    totalPaid: round2(myPayments.reduce((s, p) => s + (p.amount || 0), 0)),
    outstanding: round2(myOrders.reduce((s, o) => s + Math.max(0, (o.total || 0) - (o.amountPaid || 0)), 0)),
  };
}

// Follow-up reminders + calendar entries (approved addition). Reminder only;
// sending still needs an approved automation item + a connected channel.
export function followUpReminders(leads, { at, withinDays = 0 } = {}) {
  const now = at ? new Date(at).getTime() : Date.now();
  const horizon = now + withinDays * 86400000;
  return (leads || [])
    .filter((l) => l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() <= horizon && !['Client', 'Customer', 'Won', 'Lost', 'Archived'].includes(l.stage))
    .map((l) => ({ id: `reminder-${l.id}`, leadId: l.id, title: `Follow up ${l.name}`, dueAt: l.nextFollowUpAt, overdue: new Date(l.nextFollowUpAt).getTime() < now, channel: l.source || 'Other', kind: 'follow_up' }))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}
export function createCalendarReminder(input = {}) {
  return { id: makeId('reminder', input.id), title: requireText(input.title, 'title'), dueAt: requireText(input.dueAt, 'dueAt'), kind: input.kind || 'general', relatedId: input.relatedId || null, businessId: input.businessId || null, done: false, createdAt: nowIso(input.createdAt) };
}

// Approved automation queue: an item may only be marked ready to send when an
// approval record is Approved and the daily limit for that action is not hit.
// This module never sends; a connected official channel must do the sending.
export function queueAutomation(input = {}, { approval = null, sentToday = 0 } = {}) {
  const action = input.action || 'follow_up_message';
  const limit = action === 'new_dm' ? DAILY_LIMITS.newDmConversations : action === 'follow' ? DAILY_LIMITS.follows : null;
  const reasons = [];
  if (!approval || approval.status !== 'Approved') reasons.push('No Approved approval record for this automation');
  if (limit !== null && sentToday >= limit) reasons.push(`Daily limit reached (${limit} ${action} per day)`);
  return {
    id: makeId('auto', input.id), action, leadId: input.leadId || null, channel: input.channel || 'Instagram DM',
    message: String(input.message || ''), scheduledAt: input.scheduledAt || null,
    status: reasons.length ? 'Blocked' : 'Ready', blockedReasons: reasons, createdAt: nowIso(input.createdAt),
  };
}

export function segmentCustomers(customers, { payments = [], highValueKes = 10000 } = {}) {
  const paidBy = {};
  for (const p of payments) paidBy[p.customerId] = round2((paidBy[p.customerId] || 0) + (p.amount || 0));
  const segments = { byStage: {}, byTown: {}, byBusinessType: {}, byTag: {}, highValue: [], noPaymentYet: [] };
  for (const c of customers || []) {
    const bump = (obj, key) => { if (key) obj[key] = (obj[key] || 0) + 1; };
    bump(segments.byStage, c.stage); bump(segments.byTown, c.town); bump(segments.byBusinessType, c.businessType);
    for (const t of c.tags || []) bump(segments.byTag, t);
    if ((paidBy[c.id] || 0) >= highValueKes) segments.highValue.push(c.id);
    if (!paidBy[c.id]) segments.noPaymentYet.push(c.id);
  }
  return segments;
}

// Support enquiries + email triage (approved addition). Triage is keyword
// rules on the recorded text only; uncertain/angry/refund cases escalate to a
// human instead of auto-replying.
export function createSupportEnquiry(input = {}) {
  return {
    id: makeId('support', input.id), businessId: input.businessId || null, customerId: input.customerId || null,
    channel: input.channel || 'Email', from: String(input.from || '').trim(),
    subject: requireText(input.subject, 'subject'), message: String(input.message || ''),
    status: 'Open', priority: 'Medium', category: 'General', createdAt: nowIso(input.createdAt),
  };
}
export function triageSupport(enquiry) {
  const text = `${enquiry.subject} ${enquiry.message}`.toLowerCase();
  let category = 'General', priority = 'Medium';
  if (/(refund|charged|payment|mpesa|m-pesa|deposit|invoice|paid)/.test(text)) { category = 'Billing'; priority = 'High'; }
  else if (/(not working|error|broken|bug|down|fail)/.test(text)) { category = 'Technical'; priority = 'High'; }
  else if (/(price|quote|cost|demo|interested|book)/.test(text)) category = 'Sales';
  else if (/(cancel|close account|delete my data|privacy)/.test(text)) { category = 'Account'; priority = 'High'; }
  const escalate = priority === 'High' || /(angry|furious|scam|fraud|lawyer|report)/.test(text) || text.trim().length < 10;
  return { ...enquiry, category, priority, status: escalate ? 'Escalated' : 'Triaged', humanHandoff: escalate, handoffReason: escalate ? 'Billing/technical/account risk or unclear message — human must review before replying' : null };
}

export function recordFeedback(input = {}) {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new RangeError('Rating must be an integer 1-5');
  return { id: makeId('feedback', input.id), customerId: input.customerId || null, businessId: input.businessId || null, rating, comment: String(input.comment || ''), createdAt: nowIso(input.createdAt) };
}
export function satisfactionSummary(feedback) {
  const list = feedback || [];
  if (!list.length) return { count: 0, averageRating: null, promotersPct: null, detractorsPct: null };
  const avg = list.reduce((s, f) => s + f.rating, 0) / list.length;
  return {
    count: list.length, averageRating: round2(avg),
    promotersPct: round2((list.filter((f) => f.rating >= 4).length / list.length) * 100),
    detractorsPct: round2((list.filter((f) => f.rating <= 2).length / list.length) * 100),
  };
}
export function retentionAnalytics(orders, { at, inactiveDays = 60 } = {}) {
  const byCustomer = {};
  for (const o of orders || []) {
    if (!o.customerId) continue;
    (byCustomer[o.customerId] ||= []).push(o);
  }
  const ids = Object.keys(byCustomer);
  const now = at ? new Date(at).getTime() : Date.now();
  const repeat = ids.filter((id) => byCustomer[id].length > 1);
  const inactive = ids.filter((id) => {
    const last = Math.max(...byCustomer[id].map((o) => new Date(o.createdAt).getTime()));
    return now - last > inactiveDays * 86400000;
  });
  return {
    customersWithOrders: ids.length, repeatCustomers: repeat.length,
    repeatRatePct: ids.length ? round2((repeat.length / ids.length) * 100) : null,
    inactiveCustomers: inactive, inactiveDays,
  };
}

// Integration status: connected ONLY with an official, owner-verified record.
export function integrationStatus(channel, config = null) {
  if (config && config.official === true && config.verifiedAt && config.accountId) {
    return { channel, status: 'connected', official: true, accountId: config.accountId, verifiedAt: config.verifiedAt };
  }
  return { channel, status: 'not_connected', official: false, note: `${channel} is not connected. An official owner account/API approval is required; do not claim messages can be sent.` };
}

// Customer portal spec/view (approved addition): read-only view model of one
// customer's own demo/invoice/progress records. Auth/hosting is NOT built here.
export function customerPortalView(customerId, { orders = [], quotations = [], payments = [], demos = [] } = {}) {
  const mine = (rows) => rows.filter((r) => r.customerId === customerId);
  return {
    customerId, access: 'owner_must_provide_authenticated_portal',
    demos: mine(demos), quotations: mine(quotations), orders: mine(orders), payments: mine(payments),
    outstanding: round2(mine(orders).reduce((s, o) => s + Math.max(0, (o.total || 0) - (o.amountPaid || 0)), 0)),
    note: 'View model only. No login, hosting or public link is created by this module.',
  };
}
