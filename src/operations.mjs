// Slice 11 — operations/automation state.
// Pure state machines and records only: no worker runs here, no message is
// sent, no money moves. A "planned" external action is never reported as
// completed, and approvals bind to one exact action scope.

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const nowIso = (v) => {
  const d = new Date(v ?? Date.now());
  if (Number.isNaN(d.getTime())) throw new TypeError('A valid date is required');
  return d.toISOString();
};
const reqString = (v, name) => {
  if (typeof v !== 'string' || v.trim().length === 0) throw new TypeError(`${name} is required`);
  return v.trim();
};

// Small deterministic checksum (FNV-1a) for binding/tamper-evidence of
// records. Not a security MAC — server-side signing remains future work.
export function checksum(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

// ---------- Background jobs: schedule / retry / recovery ----------

export const JOB_STATUSES = Object.freeze(['queued', 'running', 'succeeded', 'failed', 'dead_letter', 'cancelled']);

export function createJob({ id, type, payload = {}, runAt, maxAttempts = 3, businessId = null, createdAt } = {}) {
  reqString(id, 'job id'); reqString(type, 'job type');
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw new TypeError('maxAttempts must be 1-10');
  return {
    id, type, payload: isRecord(payload) ? payload : {}, businessId,
    status: 'queued', attempts: 0, maxAttempts,
    runAt: nowIso(runAt ?? createdAt), createdAt: nowIso(createdAt),
    startedAt: null, finishedAt: null, leaseExpiresAt: null, lastError: null,
  };
}

const TRANSITIONS = {
  queued: ['running', 'cancelled'],
  running: ['succeeded', 'failed', 'queued'], // queued = recovery requeue
  failed: ['queued', 'dead_letter', 'cancelled'],
  succeeded: [], dead_letter: [], cancelled: [],
};

export function transitionJob(job, nextStatus, { at, error = null, leaseMinutes = 15, backoffBaseSeconds = 60 } = {}) {
  if (!isRecord(job) || !JOB_STATUSES.includes(job.status)) throw new TypeError('Invalid job');
  if (!TRANSITIONS[job.status].includes(nextStatus)) {
    throw new TypeError(`Job cannot move from ${job.status} to ${nextStatus}`);
  }
  const when = nowIso(at);
  const next = { ...job, status: nextStatus };
  if (nextStatus === 'running') {
    next.attempts = job.attempts + 1;
    next.startedAt = when;
    next.leaseExpiresAt = new Date(Date.parse(when) + leaseMinutes * 60_000).toISOString();
  }
  if (nextStatus === 'succeeded') { next.finishedAt = when; next.leaseExpiresAt = null; next.lastError = null; }
  if (nextStatus === 'failed') {
    next.finishedAt = when; next.leaseExpiresAt = null;
    next.lastError = typeof error === 'string' && error ? error.slice(0, 500) : 'unspecified failure';
    if (next.attempts >= next.maxAttempts) next.status = 'dead_letter';
    else {
      // Exponential backoff before the retry becomes due.
      next.status = 'queued';
      next.runAt = new Date(Date.parse(when) + backoffBaseSeconds * 2 ** (next.attempts - 1) * 1000).toISOString();
    }
  }
  if (nextStatus === 'queued' && job.status === 'running') { next.leaseExpiresAt = null; next.runAt = when; }
  return next;
}

export function dueJobs(jobs, at) {
  const when = Date.parse(nowIso(at));
  return (Array.isArray(jobs) ? jobs : []).filter(
    (j) => isRecord(j) && j.status === 'queued' && Date.parse(j.runAt) <= when,
  );
}

/** Jobs left "running" past their lease (crashed worker) are requeued or dead-lettered. */
export function recoverStaleJobs(jobs, at) {
  const when = nowIso(at);
  return (Array.isArray(jobs) ? jobs : []).map((job) => {
    if (!isRecord(job) || job.status !== 'running' || !job.leaseExpiresAt) return job;
    if (Date.parse(job.leaseExpiresAt) > Date.parse(when)) return job;
    if (job.attempts >= job.maxAttempts) {
      return { ...job, status: 'dead_letter', finishedAt: when, leaseExpiresAt: null, lastError: 'worker lease expired; attempts exhausted' };
    }
    return { ...job, status: 'queued', runAt: when, leaseExpiresAt: null, lastError: 'worker lease expired; requeued for recovery' };
  });
}

export function nextScheduledRun({ intervalMinutes, lastRunAt, from } = {}) {
  if (!Number.isFinite(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 43_200) {
    throw new TypeError('intervalMinutes must be 1-43200');
  }
  const base = Date.parse(nowIso(lastRunAt ?? from));
  return new Date(base + intervalMinutes * 60_000).toISOString();
}

// ---------- Monitoring alerts (derived, never sent from here) ----------

export function evaluateAlerts({ jobs = [], approvals = [], at, pendingApprovalHours = 24 } = {}) {
  const when = Date.parse(nowIso(at));
  const alerts = [];
  for (const job of Array.isArray(jobs) ? jobs : []) {
    if (!isRecord(job)) continue;
    if (job.status === 'dead_letter') alerts.push({ severity: 'critical', code: 'job_dead_letter', refId: job.id, message: `Job ${job.id} (${job.type}) exhausted retries: ${job.lastError ?? 'unknown error'}` });
    if (job.status === 'running' && job.leaseExpiresAt && Date.parse(job.leaseExpiresAt) <= when) {
      alerts.push({ severity: 'warning', code: 'job_lease_expired', refId: job.id, message: `Job ${job.id} is past its worker lease and needs recovery.` });
    }
  }
  for (const approval of Array.isArray(approvals) ? approvals : []) {
    if (isRecord(approval) && approval.status === 'Pending' && Date.parse(approval.createdAt) + pendingApprovalHours * 3_600_000 <= when) {
      alerts.push({ severity: 'warning', code: 'approval_stale', refId: approval.id, message: `Approval ${approval.id} has waited over ${pendingApprovalHours}h.` });
    }
  }
  return alerts;
}

// ---------- Durable audit log (append-only, hash-chained) ----------

export function appendAuditLog(log, { id, actor, action, businessId = null, detail = {}, at } = {}) {
  reqString(id, 'audit id'); reqString(actor, 'audit actor'); reqString(action, 'audit action');
  const entries = Array.isArray(log) ? log : [];
  const prev = entries[entries.length - 1] ?? null;
  const entry = {
    id, actor, action, businessId,
    detail: isRecord(detail) ? detail : {},
    at: nowIso(at),
    seq: entries.length + 1,
    prevHash: prev ? prev.hash : 'genesis',
  };
  entry.hash = checksum([entry.seq, entry.id, entry.actor, entry.action, entry.at, entry.prevHash, JSON.stringify(entry.detail)].join('|'));
  return [...entries, entry]; // new array; callers persist it durably
}

export function verifyAuditChain(log) {
  const entries = Array.isArray(log) ? log : [];
  let prevHash = 'genesis';
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    if (!isRecord(e) || e.seq !== i + 1 || e.prevHash !== prevHash) return { ok: false, brokenAtSeq: i + 1 };
    const expected = checksum([e.seq, e.id, e.actor, e.action, e.at, e.prevHash, JSON.stringify(e.detail ?? {})].join('|'));
    if (e.hash !== expected) return { ok: false, brokenAtSeq: e.seq };
    prevHash = e.hash;
  }
  return { ok: true, entries: entries.length };
}

// ---------- Action receipts: planned is never "done" ----------

export function createActionReceipt({ id, action, external = false, status = 'planned', evidenceRef = null, at, completedAt = null } = {}) {
  reqString(id, 'receipt id'); reqString(action, 'receipt action');
  if (!['planned', 'completed', 'failed'].includes(status)) throw new TypeError(`Unknown receipt status: ${status}`);
  if (status === 'completed' && external && !(typeof evidenceRef === 'string' && evidenceRef.trim())) {
    throw new TypeError('A completed external action requires an evidenceRef (e.g. provider/message id)');
  }
  return {
    id, action, external: Boolean(external), status,
    // The one field UIs must key "done" wording off:
    externalEffectConfirmed: status === 'completed' && Boolean(external) && Boolean(evidenceRef),
    evidenceRef: evidenceRef ?? null,
    createdAt: nowIso(at),
    completedAt: status === 'completed' ? nowIso(completedAt ?? at) : null,
  };
}

// ---------- Approval centre binding ----------

export const APPROVAL_CATEGORIES = Object.freeze(['spend', 'publish', 'account', 'irreversible']);

export function requiresApproval(action = {}) {
  if (!isRecord(action)) return true; // unknown action: fail closed
  if (APPROVAL_CATEGORIES.includes(action.category)) return true;
  if (action.spendsMoney || action.publishes || action.touchesAccount || action.irreversible) return true;
  return false;
}

export function actionScopeHash(action = {}) {
  return checksum(JSON.stringify({
    category: action.category ?? null, title: action.title ?? null,
    target: action.target ?? null, amount: action.amount ?? null,
    businessId: action.businessId ?? null,
  }));
}

export function createApprovalRequest({ id, action, requestedBy = 'ai', at, expiresAt = null } = {}) {
  reqString(id, 'approval id');
  if (!isRecord(action)) throw new TypeError('approval action is required');
  reqString(action.title, 'action title');
  return {
    id, title: action.title, category: action.category ?? null,
    businessId: action.businessId ?? null, target: action.target ?? null,
    amount: typeof action.amount === 'number' ? action.amount : null,
    scopeHash: actionScopeHash(action),
    status: 'Pending', requestedBy,
    createdAt: nowIso(at), decidedAt: null, decidedBy: null,
    expiresAt: expiresAt ? nowIso(expiresAt) : null,
    executesAction: false, // an approval record never executes anything itself
  };
}

export function decideApprovalRequest(request, { decision, decidedBy, at } = {}) {
  if (!isRecord(request) || request.status !== 'Pending') throw new TypeError('Only a pending approval can be decided');
  if (!['Approved', 'Rejected'].includes(decision)) throw new TypeError('decision must be Approved or Rejected');
  reqString(decidedBy, 'decidedBy');
  return { ...request, status: decision, decidedBy, decidedAt: nowIso(at) };
}

/** True only for the exact approved scope, unexpired. Any scope change voids it. */
export function canExecuteWithApproval(request, action, at) {
  if (!isRecord(request) || request.status !== 'Approved') return { allowed: false, reason: 'not_approved' };
  if (request.expiresAt && Date.parse(request.expiresAt) <= Date.parse(nowIso(at))) return { allowed: false, reason: 'approval_expired' };
  if (actionScopeHash(action ?? {}) !== request.scopeHash) return { allowed: false, reason: 'scope_changed_since_approval' };
  return { allowed: true, reason: 'approved_scope_matches' };
}

// ---------- Human handoff / escalation ----------

export const HANDOFF_REASONS = Object.freeze(['ai_unsure', 'customer_request', 'complaint', 'payment_dispute', 'legal_or_safety', 'repeated_failure']);

export function createHandoff({ id, reason, summary, businessId = null, customerRef = null, at } = {}) {
  reqString(id, 'handoff id'); reqString(summary, 'handoff summary');
  if (!HANDOFF_REASONS.includes(reason)) throw new TypeError(`Unknown handoff reason: ${reason}`);
  return {
    id, reason, summary, businessId, customerRef,
    status: 'open', escalationLevel: reason === 'legal_or_safety' || reason === 'payment_dispute' ? 2 : 1,
    createdAt: nowIso(at), resolvedAt: null, resolution: null,
    aiMayContinue: false, // AI stops on this thread until a human resolves it
  };
}

export function escalateHandoff(handoff, at) {
  if (!isRecord(handoff) || handoff.status !== 'open') throw new TypeError('Only an open handoff can escalate');
  return { ...handoff, escalationLevel: Math.min(3, handoff.escalationLevel + 1), escalatedAt: nowIso(at) };
}

export function resolveHandoff(handoff, { resolution, at } = {}) {
  if (!isRecord(handoff) || handoff.status !== 'open') throw new TypeError('Only an open handoff can be resolved');
  reqString(resolution, 'resolution');
  return { ...handoff, status: 'resolved', resolution, resolvedAt: nowIso(at), aiMayContinue: true };
}

// ---------- AI cost-control usage ledger ----------

export function recordUsage(ledger, { id, provider, model = null, units, unit = 'tokens', estimatedCost = 0, currency = null, at } = {}) {
  reqString(id, 'usage id'); reqString(provider, 'provider');
  if (!Number.isFinite(units) || units < 0) throw new TypeError('units must be a non-negative number');
  if (!Number.isFinite(estimatedCost) || estimatedCost < 0) throw new TypeError('estimatedCost must be a non-negative number');
  return [...(Array.isArray(ledger) ? ledger : []), {
    id, provider, model, units, unit, estimatedCost, currency, at: nowIso(at),
    costIsEstimate: true, // provider billing remains the source of truth
  }];
}

export function summariseUsage(ledger, { freeTierUnits = null, budgetCost = null, warnAtRatio = 0.8 } = {}) {
  const entries = (Array.isArray(ledger) ? ledger : []).filter(isRecord);
  const totalUnits = entries.reduce((s, e) => s + (Number.isFinite(e.units) ? e.units : 0), 0);
  const totalEstimatedCost = Math.round(entries.reduce((s, e) => s + (Number.isFinite(e.estimatedCost) ? e.estimatedCost : 0), 0) * 100) / 100;
  const warnings = [];
  let freeTierRatio = null, budgetRatio = null;
  if (Number.isFinite(freeTierUnits) && freeTierUnits > 0) {
    freeTierRatio = totalUnits / freeTierUnits;
    if (freeTierRatio >= 1) warnings.push({ code: 'free_tier_exceeded', message: 'Recorded usage has passed the free-tier unit limit; further calls may be billed.' });
    else if (freeTierRatio >= warnAtRatio) warnings.push({ code: 'free_tier_near_limit', message: `Recorded usage is at ${Math.round(freeTierRatio * 100)}% of the free-tier unit limit.` });
  }
  if (Number.isFinite(budgetCost) && budgetCost > 0) {
    budgetRatio = totalEstimatedCost / budgetCost;
    if (budgetRatio >= 1) warnings.push({ code: 'budget_exceeded', message: 'Estimated AI cost has passed the owner budget.' });
    else if (budgetRatio >= warnAtRatio) warnings.push({ code: 'budget_near_limit', message: `Estimated AI cost is at ${Math.round(budgetRatio * 100)}% of the owner budget.` });
  }
  return {
    entries: entries.length, totalUnits, totalEstimatedCost,
    freeTierRatio, budgetRatio, warnings,
    // Zero-capital rule: paid usage past limits needs owner approval first.
    paidCallNeedsApproval: warnings.some((w) => w.code === 'free_tier_exceeded' || w.code === 'budget_exceeded'),
  };
}
