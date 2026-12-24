// Owner batch: sleep-safe alerts, approval queue, audit chain, export guard,
// deal desk drafts, lead scoring, task lifecycle, real-record briefing.
// Pure logic only: nothing sends, posts, spends, or claims live verification.
import { sha256Hex } from './capabilities.mjs';
import { summarizeModules } from './module-wiring.mjs';

const arr = v => Array.isArray(v) ? v : [];
const rows = v => arr(v).filter(r => r && typeof r === 'object');
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v, n = 200) => String(v ?? '').slice(0, n);

// Owner rule (2026-12-24): no alarms while sleeping; queue silently.
export function sleepAwareAlert(event = {}, owner = {}) {
  const urgent = ['business_reply','website_lead','approval_needed','payment_interest','trend_alert','deal_ready'].includes(event.type);
  const sleeping = owner.sleeping === true || owner.quietHours === true;
  return {
    urgent,
    alarm: urgent && !sleeping,
    queuedSilently: urgent && sleeping,
    deliverWhenAwake: urgent && sleeping,
    voiceNote: urgent && !sleeping,
    realPhoneCall: false,
    label: urgent ? 'Satoro approval needed' : null,
    message: urgent ? str(event.summary || 'Approval needed.') : null,
    note: sleeping ? 'Owner sleeping: queued silently, no alarm.' : 'Alarm + voice note only; real phone call not claimed.',
  };
}

// Approval queue: dedupe by id, money/deal first, expired flagged, basic yes/no only.
export function approvalQueue(items = [], now = Date.now()) {
  const seen = new Set(); const out = [];
  const rank = k => ({ payment: 0, deal: 0, client_reply: 1, send: 2, post: 2, merge: 3, deploy: 3, other: 4 }[k] ?? 4);
  for (const i of rows(items)) {
    if (!i.id || seen.has(i.id) || i.status !== 'Pending') continue;
    seen.add(i.id);
    const expiresAt = i.expiresAt ? new Date(i.expiresAt).getTime() : null;
    out.push({
      id: i.id, kind: str(i.kind || 'other', 40), summary: str(i.summary || i.title || 'Approval'),
      moneyKes: Math.max(0, num(i.moneyKes)), expired: expiresAt !== null && expiresAt < now,
      decision: 'basic_yes_no', autoApproved: false,
      spendsMoney: num(i.moneyKes) > 0,
    });
  }
  out.sort((a, b) => rank(a.kind) - rank(b.kind) || b.moneyKes - a.moneyKes);
  return { queue: out, count: out.length, expiredCount: out.filter(i => i.expired).length, next: out.find(i => !i.expired) || null };
}

// Tamper-evident audit chain (hash-linked, append-only semantics).
export function auditAppend(chain = [], entry = {}) {
  const prev = rows(chain).at(-1);
  const record = {
    seq: rows(chain).length + 1,
    at: str(entry.at || new Date().toISOString(), 40),
    actor: str(entry.actor || 'satoro', 60),
    action: str(entry.action || 'note', 80),
    detail: str(entry.detail || '', 300),
    prevHash: prev ? prev.hash : 'GENESIS',
  };
  record.hash = sha256Hex(JSON.stringify(record));
  return [...rows(chain), record];
}
export function auditVerify(chain = []) {
  const list = rows(chain);
  for (let i = 0; i < list.length; i++) {
    const { hash, ...rest } = list[i];
    if (sha256Hex(JSON.stringify(rest)) !== hash) return { valid: false, atSeq: list[i].seq ?? i + 1 };
    if (i > 0 && list[i].prevHash !== list[i - 1].hash) return { valid: false, atSeq: list[i].seq ?? i + 1 };
  }
  return { valid: true, entries: list.length };
}

// Export/import guard: versioned, counts real, secret-looking keys rejected.
const SECRET_KEY = /(secret|token|password|api[_-]?key|service[_-]?role|private[_-]?key)/i;
export function exportGuard(records = {}) {
  const collections = {}; let total = 0; const rejectedKeys = [];
  for (const [k, v] of Object.entries(records && typeof records === 'object' ? records : {})) {
    if (SECRET_KEY.test(k)) { rejectedKeys.push(k); continue; }
    collections[k] = rows(v).length; total += collections[k];
  }
  return { format: 'satoro-gojo-export', version: 1, collections, total, rejectedKeys, includesSecrets: false, ownerControlled: true };
}
export function importGuard(payload = {}) {
  if (!payload || payload.format !== 'satoro-gojo-export') return { ok: false, reason: 'bad_format' };
  if (payload.version !== 1) return { ok: false, reason: 'unsupported_version' };
  const secretKeys = Object.keys(payload.collections || {}).filter(k => SECRET_KEY.test(k));
  if (secretKeys.length) return { ok: false, reason: 'secret_keys_present', secretKeys };
  return { ok: true, total: Math.max(0, num(payload.total)), needsOwnerConfirm: true, overwrites: false };
}

// Lead scoring from recorded signals only; never invents replies or revenue.
export function leadScore(lead = {}) {
  let score = 0; const reasons = [];
  if (lead.replied === true) { score += 30; reasons.push('replied'); }
  if (lead.askedPrice === true) { score += 25; reasons.push('asked_price'); }
  if (lead.wantsDemo === true) { score += 20; reasons.push('wants_demo'); }
  if (lead.noWebsite === true) { score += 15; reasons.push('no_website'); }
  if (lead.depositReady === true) { score += 40; reasons.push('deposit_ready'); }
  if (lead.stage === 'lost' || lead.optedOut === true) return { score: 0, tier: 'closed', reasons: ['closed'], contactAllowed: false };
  const tier = score >= 60 ? 'hot' : score >= 30 ? 'warm' : 'cold';
  return { score: Math.min(100, score), tier, reasons, contactAllowed: lead.optedOut !== true };
}

// Deal desk draft: prepares price/deposit message, sends nothing.
export function dealDeskDraft(lead = {}, offer = {}) {
  const priceKes = Math.max(0, num(offer.priceKes));
  const depositKes = Math.ceil(priceKes / 2);
  const name = str(lead.business || lead.name || 'there', 60);
  return {
    business: name, priceKes, depositKes, currency: 'KES',
    message: `Hi ${name}, I'm Satoro from Orvanta. The pilot is KES ${priceKes.toLocaleString('en-KE')}, with KES ${depositKes.toLocaleString('en-KE')} deposit to start. Want me to send the free demo first?`,
    sent: false, needsOwnerApproval: true, guaranteesResults: false,
    nextStep: leadScore(lead).tier === 'hot' ? 'owner_yes_then_send_demo' : 'follow_up_once',
  };
}

// Task lifecycle guard: only legal transitions, external steps need approval.
const TRANSITIONS = { queued: ['running','blocked','cancelled'], running: ['blocked','done','failed','cancelled'], blocked: ['queued','cancelled'], failed: ['queued','cancelled'], done: [], cancelled: [] };
export function taskTransition(task = {}, to = '') {
  const from = str(task.status || 'queued', 20);
  const allowed = (TRANSITIONS[from] || []).includes(to);
  if (!allowed) return { ok: false, from, to, reason: 'illegal_transition' };
  if (to === 'done' && task.externalAction === true && task.approvalReceipt !== true) {
    return { ok: false, from, to, reason: 'external_action_needs_approval_receipt' };
  }
  return { ok: true, from, to, task: { ...task, status: to } };
}

// Morning briefing from real records only (no fake money/views).
export function briefingReport(moduleRecords = {}, workspace = {}, checks = {}) {
  const s = summarizeModules(moduleRecords, workspace);
  const queue = approvalQueue(workspace.approvals);
  const lines = [
    `Hot leads: ${s.totals.hotLeads}. Deposits pending: ${s.totals.depositPending}.`,
    `Approvals waiting: ${queue.count}. Open tasks: ${s.totals.openTasks}. Blocked jobs: ${s.totals.blockedJobs}.`,
    `Recorded invoices: KES ${s.totals.invoiceTotal.toLocaleString('en-KE')} (not verified revenue).`,
  ];
  return {
    assistant: 'Satoro', status: 'NOT_DONE', lines,
    revenueVerifiedKes: checks.revenueVerified === true ? Math.max(0, num(checks.revenueKes)) : null,
    nextApproval: queue.next, nextActions: s.nextActions,
    claims: { externalActionsExecuted: false, integrationsConnected: false, revenueVerified: checks.revenueVerified === true },
    closing: 'What would you like me to handle first, sir?',
  };
}

export function ownerBatchSummary() {
  return { modules: 8, externalActionsExecuted: false, integrationsConnected: false, status: 'NOT_DONE' };
}
