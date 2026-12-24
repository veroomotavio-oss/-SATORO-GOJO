// Slice 13 — security/reliability records: export/import, backup drills,
// deletion/consent, multi-business roles, session/recovery checklist,
// rate-limit policy, fraud checks, Kenya compliance reminders.
// Pure validation/state only. No secret is accepted, stored or exported;
// checksums are tamper-evidence, not encryption or signing.

import { checksum } from './operations.mjs';
import { findSecretKeys } from './integrations.mjs';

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

export const WORKSPACE_EXPORT_VERSION = 1;
export const WORKSPACE_COLLECTIONS = Object.freeze([
  'opportunities', 'projects', 'tasks', 'notes', 'customers', 'financeEntries', 'approvals',
  'businesses', 'auditLog', 'moduleRecords', 'deletedNoteIds', 'usageLedger', 'handoffs', 'consentRecords', 'deletionRecords',
]);
export const MAX_IMPORT_BYTES = 5_000_000;

// ---------- Export / import ----------

export function exportWorkspace(workspace, { exportedAt, exportedBy = 'owner' } = {}) {
  if (!isRecord(workspace)) throw new TypeError('workspace must be an object');
  const secrets = findSecretKeys(workspace);
  if (secrets.length > 0) throw new TypeError(`Refusing to export secret-like fields: ${secrets.join(', ')}`);
  const data = {};
  for (const key of WORKSPACE_COLLECTIONS) {
    if (workspace[key] !== undefined) data[key] = workspace[key];
  }
  const envelope = {
    kind: 'satoro-gojo-workspace-export',
    version: WORKSPACE_EXPORT_VERSION,
    exportedAt: nowIso(exportedAt),
    exportedBy,
    data,
  };
  envelope.checksum = checksum(JSON.stringify(data));
  return envelope;
}

export function validateWorkspaceExport(input) {
  const errors = [];
  let envelope = input;
  if (typeof input === 'string') {
    if (input.length > MAX_IMPORT_BYTES) return { ok: false, errors: ['import exceeds size limit'] };
    try { envelope = JSON.parse(input); } catch { return { ok: false, errors: ['import is not valid JSON'] }; }
  }
  if (!isRecord(envelope)) return { ok: false, errors: ['export envelope must be an object'] };
  if (envelope.kind !== 'satoro-gojo-workspace-export') errors.push('unrecognised export kind');
  if (envelope.version !== WORKSPACE_EXPORT_VERSION) errors.push(`unsupported export version: ${envelope.version}`);
  if (!isRecord(envelope.data)) errors.push('export data must be an object');
  if (errors.length > 0) return { ok: false, errors };

  for (const key of findSecretKeys(envelope.data)) errors.push(`secret-like field in import: ${key}`);
  for (const [key, value] of Object.entries(envelope.data)) {
    if (!WORKSPACE_COLLECTIONS.includes(key)) { errors.push(`unknown collection: ${key}`); continue; }
    if (key === 'moduleRecords') {
      if (!isRecord(value) || Object.values(value).some((v) => !Array.isArray(v))) errors.push('moduleRecords must be an object of arrays');
      continue;
    }
    if (key === 'deletedNoteIds') {
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) errors.push('deletedNoteIds must be an array of strings');
      continue;
    }
    if (!Array.isArray(value)) { errors.push(`${key} must be an array`); continue; }
    const ids = new Set();
    for (const record of value) {
      if (!isRecord(record) || typeof record.id !== 'string' || !record.id) {
        errors.push(`${key} contains a record without a string id`); break;
      }
      if (ids.has(record.id)) { errors.push(`${key} contains duplicate id: ${record.id}`); break; }
      ids.add(record.id);
    }
  }
  if (typeof envelope.checksum !== 'string' || envelope.checksum !== checksum(JSON.stringify(envelope.data))) {
    errors.push('checksum mismatch — file is corrupted or was modified after export');
  }
  return { ok: errors.length === 0, errors, envelope: errors.length === 0 ? envelope : null };
}

/** Import = validate, then hand back data. Merging/conflict handling stays with workspace-merge. */
export function importWorkspace(input) {
  const result = validateWorkspaceExport(input);
  if (!result.ok) return { ok: false, errors: result.errors, data: null, recordCounts: null };
  const recordCounts = Object.fromEntries(
    Object.entries(result.envelope.data).map(([k, v]) => [k, Array.isArray(v) ? v.length : Object.values(v).reduce((n, a) => n + a.length, 0)]),
  );
  return { ok: true, errors: [], data: result.envelope.data, recordCounts, exportedAt: result.envelope.exportedAt ?? null };
}

// ---------- Backup / restore drill records ----------

export function createBackupRecord({ id, envelope, destination = 'owner_device', at } = {}) {
  reqString(id, 'backup id');
  const check = validateWorkspaceExport(envelope);
  if (!check.ok) throw new TypeError(`Cannot record an invalid backup: ${check.errors.join('; ')}`);
  return {
    id, destination, createdAt: nowIso(at),
    checksum: envelope.checksum,
    recordCounts: Object.fromEntries(Object.entries(envelope.data).map(([k, v]) => [k, Array.isArray(v) ? v.length : Object.values(v).reduce((n, a) => n + a.length, 0)])),
    restoreDrill: null, // a backup is unproven until a drill passes
  };
}

export function recordRestoreDrill(backup, { envelope, at, restoredTo = 'test_workspace' } = {}) {
  if (!isRecord(backup)) throw new TypeError('backup record is required');
  const check = validateWorkspaceExport(envelope);
  const countsMatch = check.ok && Object.entries(backup.recordCounts ?? {}).every(
    ([k, n]) => (envelope.data[k]?.length ?? 0) === n,
  );
  const passed = check.ok && envelope.checksum === backup.checksum && countsMatch;
  return {
    ...backup,
    restoreDrill: {
      at: nowIso(at), restoredTo, passed,
      detail: passed ? 'Checksum and record counts match the backup.'
        : `Drill failed: ${check.ok ? 'checksum or record counts differ from the backup.' : check.errors.join('; ')}`,
    },
  };
}

// ---------- Consent / data deletion records ----------

export function createConsentRecord({ id, subjectRef, purpose, granted, at, method = 'explicit_opt_in' } = {}) {
  reqString(id, 'consent id'); reqString(subjectRef, 'subjectRef'); reqString(purpose, 'purpose');
  if (typeof granted !== 'boolean') throw new TypeError('granted must be true or false');
  return { id, subjectRef, purpose, granted, method, recordedAt: nowIso(at), withdrawnAt: null };
}

export function withdrawConsent(record, at) {
  if (!isRecord(record)) throw new TypeError('consent record is required');
  return { ...record, granted: false, withdrawnAt: nowIso(at) };
}

export function isConsentActive(records, subjectRef, purpose) {
  const relevant = (Array.isArray(records) ? records : [])
    .filter((r) => isRecord(r) && r.subjectRef === subjectRef && r.purpose === purpose)
    .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  const latest = relevant[relevant.length - 1];
  return Boolean(latest && latest.granted && !latest.withdrawnAt);
}

export function createDeletionRecord({ id, subjectRef, scope, requestedAt, completedAt = null, verifiedBy = null } = {}) {
  reqString(id, 'deletion id'); reqString(subjectRef, 'subjectRef'); reqString(scope, 'scope');
  // Completion is only claimed with a verifier; otherwise it stays requested.
  const completed = Boolean(completedAt && verifiedBy);
  return {
    id, subjectRef, scope,
    status: completed ? 'completed' : 'requested',
    requestedAt: nowIso(requestedAt),
    completedAt: completed ? nowIso(completedAt) : null,
    verifiedBy: completed ? verifiedBy : null,
  };
}

// ---------- Multi-business roles / permissions ----------

export const ROLES = Object.freeze(['owner', 'admin', 'member', 'viewer']);
export const ROLE_PERMISSIONS = Object.freeze({
  owner: Object.freeze(['read', 'write', 'approve', 'manage_members', 'export', 'delete_data', 'manage_billing']),
  admin: Object.freeze(['read', 'write', 'approve', 'export']),
  member: Object.freeze(['read', 'write']),
  viewer: Object.freeze(['read']),
});

/** memberships: [{businessId, role}] — permission is per business, never global by accident. */
export function can(memberships, businessId, permission) {
  const membership = (Array.isArray(memberships) ? memberships : [])
    .find((m) => isRecord(m) && m.businessId === businessId);
  if (!membership) return false;
  return (ROLE_PERMISSIONS[membership.role] ?? []).includes(permission);
}

export function accessibleBusinesses(memberships) {
  return (Array.isArray(memberships) ? memberships : [])
    .filter((m) => isRecord(m) && typeof m.businessId === 'string' && ROLES.includes(m.role))
    .map((m) => ({ businessId: m.businessId, role: m.role }));
}

// ---------- Session / recovery checklist ----------

export const RECOVERY_CHECKLIST_ITEMS = Object.freeze([
  'strong_unique_password', 'recovery_email_verified', 'active_sessions_reviewed',
  'backup_exported', 'restore_drill_passed', 'approval_alerts_tested',
]);

export function createRecoveryChecklist() {
  return Object.fromEntries(RECOVERY_CHECKLIST_ITEMS.map((item) => [item, { done: false, doneAt: null }]));
}

export function completeChecklistItem(checklist, item, at) {
  if (!RECOVERY_CHECKLIST_ITEMS.includes(item)) throw new TypeError(`Unknown checklist item: ${item}`);
  const base = isRecord(checklist) ? checklist : createRecoveryChecklist();
  return { ...base, [item]: { done: true, doneAt: nowIso(at) } };
}

export function checklistStatus(checklist) {
  const items = RECOVERY_CHECKLIST_ITEMS.map((item) => ({
    item, done: Boolean(checklist?.[item]?.done), doneAt: checklist?.[item]?.doneAt ?? null,
  }));
  const done = items.filter((i) => i.done).length;
  return { items, done, total: items.length, complete: done === items.length };
}

// ---------- Rate-limit policy (config + decision; enforcement is backend) ----------

export const DEFAULT_RATE_LIMIT_POLICY = Object.freeze({
  windowSeconds: 60,
  maxRequestsPerWindow: 60,
  maxAiRequestsPerWindow: 20,
  scope: 'per_account_and_ip',
  distributed: false, // honest: single-instance until a shared store exists
});

export function validateRateLimitPolicy(policy) {
  const errors = [];
  if (!isRecord(policy)) return { ok: false, errors: ['policy must be an object'] };
  for (const key of ['windowSeconds', 'maxRequestsPerWindow', 'maxAiRequestsPerWindow']) {
    if (!Number.isInteger(policy[key]) || policy[key] < 1) errors.push(`${key} must be a positive integer`);
  }
  if (policy.maxAiRequestsPerWindow > policy.maxRequestsPerWindow) errors.push('AI limit cannot exceed the overall limit');
  return { ok: errors.length === 0, errors };
}

export function rateLimitDecision({ countInWindow, policy = DEFAULT_RATE_LIMIT_POLICY, aiRequest = false } = {}) {
  const limit = aiRequest ? policy.maxAiRequestsPerWindow : policy.maxRequestsPerWindow;
  if (!Number.isInteger(countInWindow) || countInWindow < 0) throw new TypeError('countInWindow must be a non-negative integer');
  return countInWindow < limit
    ? { allowed: true, remaining: limit - countInWindow - 1, retryAfterSeconds: null }
    : { allowed: false, remaining: 0, retryAfterSeconds: policy.windowSeconds };
}

// ---------- Fraud / scam check before supplier or client payment ----------

export const FRAUD_SIGNALS = Object.freeze([
  'pressure_to_pay_fast', 'price_far_below_market', 'no_verifiable_identity',
  'payment_to_personal_account_for_business', 'refuses_written_terms',
  'new_account_no_history', 'asks_for_codes_or_passwords', 'changed_payment_details_last_minute',
]);

export function assessFraudRisk(signals = []) {
  const present = (Array.isArray(signals) ? signals : []).filter((s) => FRAUD_SIGNALS.includes(s));
  const hardStop = present.includes('asks_for_codes_or_passwords') || present.includes('changed_payment_details_last_minute');
  if (hardStop || present.length >= 3) {
    return { decision: 'hold', signals: present, message: 'Do not pay. Verify identity and payment details through an independent channel first.' };
  }
  if (present.length >= 1) {
    return { decision: 'verify_first', signals: present, message: 'Verify the counterparty and terms in writing before any payment; owner approval required.' };
  }
  return { decision: 'no_signals_recorded', signals: [], message: 'No fraud signals recorded — this is not a guarantee of safety; normal approval rules still apply.' };
}

// ---------- Kenya legal/tax/privacy reminders (not legal advice) ----------

export function complianceReminders({ collectsCustomerData = false, sellsToCustomers = false, hasEmployees = false } = {}) {
  const reminders = [
    { code: 'business_registration', text: 'Confirm business name/company registration status for each business you operate.' },
    { code: 'kra_tax', text: 'Keep sales/expense records for KRA tax obligations; confirm filing duties for your setup with a qualified adviser.' },
    { code: 'records_retention', text: 'Retain invoices, receipts and payment proofs; export backups regularly.' },
  ];
  if (collectsCustomerData) {
    reminders.push(
      { code: 'data_protection_act', text: 'Kenya Data Protection Act: collect only needed customer data, record consent, honour access/deletion requests.' },
      { code: 'privacy_notice', text: 'Publish a plain-language privacy notice wherever customer data is collected.' },
    );
  }
  if (sellsToCustomers) reminders.push({ code: 'consumer_terms', text: 'State prices, delivery and refund terms clearly before taking payment.' });
  if (hasEmployees) reminders.push({ code: 'employment', text: 'Confirm contracts, PAYE and statutory deductions with a qualified adviser before hiring.' });
  return { reminders, disclaimer: 'Reminders only — not legal or tax advice. Confirm with a qualified Kenyan adviser.' };
}

// ---------- Offline / sync conflict recovery plan ----------

export function conflictRecoveryPlan({ localCounts = {}, remoteCounts = {}, conflictedIds = [] } = {}) {
  const ids = Array.isArray(conflictedIds) ? conflictedIds.filter((i) => typeof i === 'string') : [];
  return {
    hasConflict: ids.length > 0,
    conflictedIds: ids,
    localCounts, remoteCounts,
    // Never auto-overwrite: preserve both, owner picks, keep a backup copy.
    steps: ids.length === 0
      ? ['No conflict detected; normal revision-guarded sync applies.']
      : [
        'Preserve a backup copy of both local and remote versions before resolving.',
        'Show the owner the differing records; never silently overwrite either side.',
        'Apply the owner choice (keep local / use cloud) per the existing conflict flow.',
        'Record the resolution in the audit log.',
      ],
    autoOverwrite: false,
  };
}
