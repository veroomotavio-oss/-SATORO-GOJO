// Core-23 orchestration layer (2026-12-24).
// Fast-first, zero-capital, evidence-gated. This module connects the
// already-tested domain logic into owner workflows: discovery -> intelligence
// -> approved launch -> workforce -> operations -> sales/support -> finance
// -> growth -> CEO report. It performs NO external action itself: sending,
// publishing, spending and payments stay behind owner approval + connected
// integration evidence. Meta/WhatsApp skipped, Brave pending (owner).

const arr = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round2 = (n) => Math.round(n * 100) / 100;
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
export const esc = (v) => text(v, 500).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CORE23 = Object.freeze([
  [1, 'Autonomous Business Discovery', 'partial', 'Gemini hypotheses + evidence scoring live; live web research blocked on Brave decision'],
  [2, 'Business Intelligence', 'partial', 'Scoring/estimates in core23 + discovery-evidence; no live market data yet'],
  [3, 'Autonomous Business Creation', 'partial', 'Drafts + launch plan after approval; no auto account/domain creation'],
  [4, 'Website and Online Store Builder', 'partial', 'Draft HTML generator; publishing/domain/email need owner + hosting evidence'],
  [5, 'Autonomous AI Workforce', 'partial', 'Roles, assignment, worker heartbeat live; only internal jobs execute'],
  [6, 'Business Operations Automation', 'partial', 'Operations tick plans routine work; external steps gated'],
  [7, 'Marketing and Advertising', 'partial', 'Campaign/content drafts; no video generation, Meta publishing skipped'],
  [8, 'Customer Acquisition and Sales', 'partial', 'CRM/pipeline/follow-ups wired; lead sources are manual/approved outreach'],
  [9, 'Customer Support', 'partial', 'Triage + escalation drafts; WhatsApp/Meta channels skipped'],
  [10, 'Financial Intelligence', 'partial', 'Cashbook/P&L/forecast/briefing wired; manual records, not bank-verified'],
  [11, 'Payment Integrations', 'partial', 'Google Pay TEST, PayPal.Me, M-Pesa manual; owner details + test payment pending'],
  [12, 'Supplier and Partnership Management', 'partial', 'Comparison logic; supplier discovery needs live research (Brave)'],
  [13, 'Product and Service Delivery', 'partial', 'Orders/inventory logic; fulfilment transitions in core23'],
  [14, 'Legal and Compliance Intelligence', 'partial', 'Research checklist only; not legal advice, sources required'],
  [15, 'Real-Time Internet Access', 'blocked', 'Brave key/pricing decision pending; hypothesis-only until then'],
  [16, 'Autonomous Background Execution', 'partial', 'GitHub Actions worker every 15 min, green tick verified; job types expanding'],
  [17, 'Owner Approval and Control', 'partial', 'Approval centre + receipts + signing; approvals do not auto-execute external actions'],
  [18, 'Multiple Business Management', 'partial', 'Business scoping + switcher + combined briefing (Batch A)'],
  [19, 'Business Growth and Optimization', 'partial', 'Reinvestment recommendation from recorded net; owner decides'],
  [20, 'Reporting and Accountability', 'partial', 'Daily briefing + CEO report generator; scheduled delivery pending'],
  [21, 'Security, Reliability and Recovery', 'partial', 'Auth/RLS/audit/encrypted backup models; backup drill + redirect fix pending'],
  [22, 'Integrations and Connectivity', 'partial', 'Gemini/Supabase/Render/Expo live; Meta/WhatsApp skipped, Brave pending'],
  [23, 'Final Owner Experience', 'partial', 'Swipe UI + briefing + approvals; APK/TECNO test pending'],
].map(([id, name, status, evidence]) => Object.freeze({ id, name, status, evidence })));

export function researchGate({ braveKeyPresent = false, sources = [] } = {}) {
  const valid = arr(sources).filter((s) => /^https?:\/\//.test(String(s.url || '')));
  if (!braveKeyPresent) return { status: 'hypothesis_only', liveResearch: false, validSources: valid.length, label: 'Brave pending: treat as hypothesis, not verified market evidence.' };
  return { status: valid.length >= 3 ? 'evidence_backed' : 'insufficient_sources', liveResearch: true, validSources: valid.length, label: valid.length >= 3 ? 'Evidence-backed.' : 'Need at least 3 valid sources.' };
}

export function evaluateOpportunity(o = {}, opts = {}) {
  const startup = Math.max(0, num(o.startupCostKes));
  const monthlyCost = Math.max(0, num(o.monthlyCostKes));
  const price = Math.max(0, num(o.priceKes));
  const customers = Math.max(0, num(o.expectedCustomersPerMonth));
  const revenue = round2(price * customers);
  const monthlyProfit = round2(revenue - monthlyCost);
  const gate = researchGate(opts);
  let score = 0;
  if (startup === 0) score += 30; else if (startup <= 5000) score += 20; else if (startup <= 30000) score += 10;
  if (o.demandSignal) score += 20;
  if (o.fastToTest) score += 15;
  if (monthlyProfit > 0) score += 20;
  if (gate.status === 'evidence_backed') score += 15;
  if (o.regulated) score -= 40;
  if (o.needsStock) score -= 15;
  if (num(o.competitors) > 20) score -= 10;
  score = clamp(Math.round(score), 0, 100);
  const paybackMonths = monthlyProfit > 0 && startup > 0 ? round2(startup / monthlyProfit) : (startup === 0 ? 0 : null);
  return {
    name: text(o.name) || 'Unnamed opportunity', score, evidenceStatus: gate.status,
    startupCostKes: startup, monthlyCostKes: monthlyCost, estimatedMonthlyRevenueKes: revenue,
    estimatedMonthlyProfitKes: monthlyProfit, paybackMonths,
    zeroCapital: startup === 0,
    recommendation: score >= 65 && monthlyProfit > 0 ? 'present_for_owner_approval' : score >= 40 ? 'test_cheap_first' : 'skip_or_research_more',
    risks: [o.regulated && 'Regulated: legal check before launch', o.needsStock && 'Needs stock: preorder/deposit proof first', gate.status !== 'evidence_backed' && 'Evidence not live-verified (Brave pending)'].filter(Boolean),
    note: 'Estimates only. No profit is guaranteed; owner approval required before build/spend/contact.',
  };
}

export function compareOpportunities(list = [], opts = {}) {
  return arr(list).map((o) => evaluateOpportunity(o, opts)).sort((a, b) => b.score - a.score);
}

export function createLaunchPlan(opportunity = {}, { ownerApproved = false } = {}) {
  const ev = evaluateOpportunity(opportunity);
  if (!ownerApproved) return { status: 'blocked_awaiting_owner_approval', opportunity: ev.name, tasks: [], note: 'Basic yes from owner first. Nothing built, sent or spent.' };
  const roles = ['Research', 'Branding', 'Website', 'Sales', 'Marketing', 'Finance', 'Operations'];
  return {
    status: 'approved_draft_plan', opportunity: ev.name, zeroCapital: ev.zeroCapital,
    tasks: roles.map((role, i) => ({ id: `launch-${i + 1}`, role, title: `${role} setup for ${ev.name}`, status: 'queued', externalAction: false, approvalForExternal: true, verify: 'Evidence link/record required before marking done' })),
    gates: ['No spend without owner yes', 'No publishing/sending without approval + connected channel', 'No payment claim without verified proof'],
  };
}

export function generateWebsiteDraft(b = {}) {
  const name = esc(b.name || 'Business');
  const services = arr(b.services).slice(0, 12).map((s) => `<li>${esc(s.name || s)}${s.price ? ` — ${esc(s.price)}` : ' — ask for price'}</li>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name} (demo)</title></head><body><p>DEMO CONCEPT by SATORO GOJO — not the official website.</p><h1>${name}</h1><p>${esc(b.tagline || 'Bookings and enquiries made easy.')}</p><h2>Services</h2><ul>${services || '<li>Ask in DM for services and prices.</li>'}</ul><p>Contact: ${esc(b.contact || 'DM to book')}</p></body></html>`;
  return { html, publishable: false, status: 'draft_only', needs: ['Owner approval', 'Hosting/domain decision (spend gate)', 'Live URL verification after publish'], fakeReviews: false, inventedPrices: false };
}

export function assignWorkforce(tasks = [], agents = []) {
  const pool = arr(agents).length ? arr(agents) : [{ role: 'Research' }, { role: 'Sales' }, { role: 'Marketing' }, { role: 'Finance' }, { role: 'Operations' }];
  const load = new Map(pool.map((a) => [a.role, 0]));
  return arr(tasks).map((t) => {
    const wanted = pool.find((a) => a.role === t.role);
    const role = wanted ? wanted.role : [...load.entries()].sort((a, b) => a[1] - b[1])[0][0];
    load.set(role, load.get(role) + 1);
    return { ...t, assignedRole: role, permissions: { externalSend: false, spend: false, publish: false }, verifyBeforeDone: true };
  });
}

export function operationsTick(state = {}, { at } = {}) {
  const atIso = at && !Number.isNaN(Date.parse(at)) ? at : new Date().toISOString();
  const approvals = arr(state.approvals).filter((a) => a.status === 'Pending');
  const blocked = arr(state.jobs).filter((j) => j.status === 'Blocked');
  const failed = arr(state.jobs).filter((j) => j.status === 'Failed');
  const due = arr(state.jobs).filter((j) => j.status === 'Queued' && (!j.dueAt || j.dueAt <= atIso));
  return {
    at: atIso, routineInternalJobsDue: due.map((j) => j.id),
    problems: [...blocked.map((j) => `Blocked job ${j.id}`), ...failed.map((j) => `Failed job ${j.id}: retry only with idempotency key`)],
    interruptOwner: approvals.length > 0 || failed.length > 0,
    approvalsWaiting: approvals.length,
    rule: 'Routine internal work proceeds; interrupt owner only for approvals, money, failures, irreversible external actions. No alarms while sleeping.',
  };
}

export function marketingCampaignDraft(b = {}) {
  const name = text(b.name) || 'Business';
  const angles = ['Missed customers when busy', 'No website, no bookings', 'One video, many posts', 'Reply in seconds'];
  return { business: name, status: 'draft_only', publishGate: 'Owner approval + connected channel (Meta skipped)', items: angles.map((angle, i) => ({ day: i + 1, angle, hook: `${name}: ${angle}`, cta: 'DM DEMO', posted: false, performance: null })) };
}

export function followUpQueue(leads = [], { at } = {}) {
  const today = (at || new Date().toISOString()).slice(0, 10);
  return arr(leads).filter((l) => l.nextFollowUp && String(l.nextFollowUp).slice(0, 10) <= today && !['client', 'lost', 'Client', 'Lost'].includes(l.stage))
    .map((l) => ({ id: l.id, stage: l.stage || 'Lead', due: l.nextFollowUp, draft: 'Hi, following up as Satoro from Orvanta. Want the free demo made for your business?', sendGate: 'Approved pattern + platform limits; no demo link in first DM' }));
}

export function supportTriage(message = '') {
  const m = String(message).toLowerCase();
  const urgent = /(refund|complaint|angry|scam|legal|police|chargeback)/.test(m);
  const booking = /(book|appointment|price|how much|location|open)/.test(m);
  return { category: urgent ? 'escalate_owner' : booking ? 'booking_or_price' : 'general', escalate: urgent, autoReplyAllowed: !urgent, draft: urgent ? null : 'Thanks for messaging. Share the service and preferred day/time and we will confirm.', channelGate: 'WhatsApp/Meta skipped: draft only until channel connected' };
}

export function financialIntelligence(entries = []) {
  let income = 0, expense = 0;
  for (const e of arr(entries)) { if (e.type === 'income') income += num(e.amount); else if (e.type === 'expense') expense += num(e.amount); }
  income = round2(income); expense = round2(expense);
  const net = round2(income - expense);
  return { income, expense, net, marginPct: income > 0 ? round2((net / income) * 100) : null, verified: false, label: 'Manual records, not bank-verified profit.', reinvestment: net > 0 ? { reserve: round2(net * 0.3), reinvest: round2(net * 0.5), owner: round2(net * 0.2), note: 'Recommendation only; owner approval before spend.' } : { note: 'No recorded net profit: stay zero-capital, collect deposit first.' } };
}

export function paymentVerificationGate(p = {}) {
  const evidence = Boolean(p.proofCode && p.amountMatches && p.recipientMatches);
  return { status: evidence ? 'verified_by_owner_evidence' : 'unverified', claimPaid: evidence, method: text(p.method) || 'manual', rule: 'Never claim payment succeeded without proof code + amount + recipient matching a real statement/message.' };
}

export function supplierComparison(suppliers = []) {
  return arr(suppliers).map((s) => ({ name: text(s.name), priceKes: num(s.priceKes), deliveryDays: num(s.deliveryDays), verified: Boolean(s.verified), score: clamp(100 - num(s.priceKes) / 100 - num(s.deliveryDays) * 2 + (s.verified ? 20 : -20), 0, 100), fraudCheck: s.verified ? 'Still verify before paying' : 'Unverified: no payment, sample/escrow/deposit proof first' })).sort((a, b) => b.score - a.score);
}

const ORDER_FLOW = { new: ['confirmed', 'cancelled'], confirmed: ['fulfilling', 'cancelled'], fulfilling: ['delivered', 'refunded'], delivered: ['refunded'], cancelled: [], refunded: [] };
export function orderTransition(order = {}, next, { ownerApproved = false } = {}) {
  const from = String(order.status || 'new');
  if (!(ORDER_FLOW[from] || []).includes(next)) return { ok: false, status: from, error: `Cannot move ${from} -> ${next}` };
  if (next === 'refunded' && !ownerApproved) return { ok: false, status: from, error: 'Refund needs owner approval' };
  return { ok: true, status: next, evidenceRequired: next === 'delivered' ? 'Delivery proof/customer confirmation' : null };
}

export function legalResearchChecklist({ country = 'Kenya', businessType = 'service' } = {}) {
  return { country, businessType, status: 'research_checklist_not_legal_advice', items: ['Business registration/name search', 'Tax PIN and filing obligations', 'County/trade licence', 'Sector licence if regulated', 'Data protection/consent', 'Consumer/refund rules'], sourcesRequired: true, note: 'Verify on official government sources before acting; Brave/live research pending.' };
}

export function backgroundJobPlan(jobs = [], { at } = {}) {
  const tick = operationsTick({ jobs }, { at });
  return { ...tick, cadence: 'Worker every 15 minutes (GitHub Actions, best-effort)', resumeRule: 'Idempotency key per job; completed steps never repeat; expired leases recovered.' };
}

export function approvalCentre(items = []) {
  const rank = { payment: 0, spend: 1, external_send: 2, publish: 3, other: 4 };
  return arr(items).filter((i) => i.status === 'Pending').sort((a, b) => (rank[a.kind] ?? 4) - (rank[b.kind] ?? 4))
    .map((i) => ({ id: i.id, kind: i.kind || 'other', title: text(i.title), decision: 'owner_basic_yes_no', noAlarmWhileSleeping: true }));
}

export function multiBusinessReport(businesses = []) {
  const rows = arr(businesses).map((b) => ({ id: text(b.id) || 'default', finance: financialIntelligence(b.financeEntries || []), openTasks: arr(b.tasks).filter((t) => !t.done).length, leads: arr(b.leads).length }));
  return { businesses: rows, combinedNet: round2(rows.reduce((s, r) => s + r.finance.net, 0)), label: 'Recorded manual data only.' };
}

export function growthPlan(metrics = {}) {
  const net = num(metrics.net);
  return { status: net > 0 ? 'expand_what_worked' : 'prove_first', steps: net > 0 ? ['Reinvest into the offer that produced recorded income', 'Raise price test 10% on new clients', 'Add one adjacent service'] : ['Collect first deposit', 'Keep zero-capital', 'Do not buy stock/ads/tools yet'], ownerApprovalForSpend: true };
}

export function integrationHealth(integrations = []) {
  const known = { gemini: 'live_verified', supabase: 'live_verified', render: 'live_verified', expo: 'token_added', worker: 'green_tick_verified', meta: 'skipped', whatsapp: 'skipped', brave: 'pending_owner_decision', payments: 'code_merged_test_pending' };
  const rows = Object.entries(known).map(([id, status]) => ({ id, status }));
  for (const i of arr(integrations)) { const r = rows.find((x) => x.id === i.id); if (r && i.evidence) r.status = i.status || r.status; }
  return { integrations: rows, rule: 'Status changes only with evidence; skipped/pending never reported as connected.' };
}

export function ceoDailyReport(state = {}, opts = {}) {
  const fin = financialIntelligence(state.financeEntries || []);
  const tick = operationsTick(state, opts);
  const approvals = approvalCentre(state.approvals || []);
  return {
    headline: tick.interruptOwner ? 'Owner attention needed' : 'No urgent owner action recorded',
    finance: fin, approvalsWaiting: approvals.length, problems: tick.problems,
    openTasks: arr(state.tasks).filter((t) => !t.done).length,
    integrations: integrationHealth(state.integrations || []).integrations,
    lines: [`Recorded income ${fin.income}, expenses ${fin.expense}, net ${fin.net} (manual, unverified).`, `${approvals.length} approval(s) waiting.`, tick.problems.length ? `Problems: ${tick.problems.join('; ')}` : 'No blocked/failed jobs recorded.'],
  };
}

export function ownerCommandSummary(state = {}, opts = {}) {
  return { report: ceoDailyReport(state, opts), approvals: approvalCentre(state.approvals || []), core23: CORE23, status: 'NOT DONE', nextFastSteps: ['Deploy merged batches', 'Supabase redirect fix', 'Owner payment details + test payment', 'APK build + TECNO KI5q test', 'Brave decision'] };
}
