// Review-blocker hardening — pure, fail-closed helpers.
// Covers: full-payload single-use approvals (owner != requester),
// account-scoped local store keys, worker anti-starvation + lease clock
// guard + async store adapter, executor payload allowlists + idempotency
// fingerprint + connection business/account binding, sync tombstones +
// serialized queue, backend workspace schema validation + minimal health +
// proxy-aware rate-limit key. Nothing here executes an external effect,
// connects an account, or claims server-side signing: receipts must still
// be stored/consumed server-side in production (see docs/HARDENING.md).

// FNV-1a checksum, same algorithm as operations.mjs (kept local so this
// module has no import cycle; tamper-evidence only, not a server MAC).
function checksum(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const reqString = (v, name) => {
  if (typeof v !== 'string' || v.trim().length === 0) throw new TypeError(`${name} is required`);
  return v.trim();
};
const nowIso = (v) => {
  const d = new Date(v ?? Date.now());
  if (Number.isNaN(d.getTime())) throw new TypeError('A valid date is required');
  return d.toISOString();
};

/** Deterministic canonical JSON: sorted keys, no undefined/functions. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort()
      .filter((k) => value[k] !== undefined && typeof value[k] !== 'function')
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** Dual-seed digest of the FULL value (tamper-evidence, not a server MAC). */
export function fullPayloadHash(value) {
  const text = canonicalJson(value ?? null);
  return `${checksum(text)}${checksum(`gojo:${text.length}:${text}`)}`;
}

// ---------- Approvals: full payload, single-use, owner != requester ----------

export function createBoundApproval({ id, action, payload = {}, requestedBy, ownerId, at, expiresAt = null } = {}) {
  reqString(id, 'approval id'); reqString(requestedBy, 'requestedBy'); reqString(ownerId, 'ownerId');
  if (!isRecord(action)) throw new TypeError('approval action is required');
  reqString(action.title, 'action title');
  if (requestedBy === ownerId) throw new TypeError('requester cannot be the approving owner');
  return {
    id, title: action.title, category: action.category ?? null,
    businessId: action.businessId ?? null, ownerId, requestedBy,
    // Binds category/title/target/amount/business AND every payload field.
    payloadHash: fullPayloadHash({ action, payload }),
    status: 'Pending', singleUse: true, consumedAt: null, consumedBy: null,
    createdAt: nowIso(at), decidedAt: null, decidedBy: null,
    expiresAt: expiresAt ? nowIso(expiresAt) : null, executesAction: false,
  };
}

export function decideBoundApproval(request, { decision, decidedBy, at } = {}) {
  if (!isRecord(request) || request.status !== 'Pending') throw new TypeError('Only a pending approval can be decided');
  if (!['Approved', 'Rejected'].includes(decision)) throw new TypeError('decision must be Approved or Rejected');
  reqString(decidedBy, 'decidedBy');
  if (decidedBy === request.requestedBy) throw new TypeError('requester cannot approve their own request');
  if (request.ownerId && decidedBy !== request.ownerId) throw new TypeError('only the owner can decide this approval');
  return { ...request, status: decision, decidedBy, decidedAt: nowIso(at) };
}

/**
 * Consume an approved receipt exactly once for the exact action+payload.
 * Returns {allowed:false, reason} or {allowed:true, receipt} where receipt
 * is the consumed copy that MUST be persisted before executing; a second
 * consume of that copy always fails.
 */
export function consumeBoundApproval(request, { action, payload = {}, at } = {}) {
  if (!isRecord(request) || request.status !== 'Approved') return { allowed: false, reason: 'not_approved' };
  if (request.consumedAt) return { allowed: false, reason: 'approval_already_consumed' };
  if (request.expiresAt && Date.parse(request.expiresAt) <= Date.parse(nowIso(at))) {
    return { allowed: false, reason: 'approval_expired' };
  }
  if (fullPayloadHash({ action: action ?? {}, payload }) !== request.payloadHash) {
    return { allowed: false, reason: 'payload_changed_since_approval' };
  }
  return {
    allowed: true, reason: 'approved_exact_payload_consumed',
    receipt: { ...request, consumedAt: nowIso(at), consumedBy: request.decidedBy },
  };
}

// ---------- Account-scoped local store ----------

export function accountScopedKey(accountId, key) {
  reqString(accountId, 'accountId'); reqString(key, 'key');
  if (/[^A-Za-z0-9._-]/.test(accountId)) throw new TypeError('accountId has unsupported characters');
  return `gojo:${accountId}:${key}`;
}

/** Refuse a persisted workspace that belongs to a different account. */
export function assertWorkspaceAccount(workspace, accountId) {
  if (!isRecord(workspace)) return { ok: false, reason: 'invalid_workspace' };
  if (workspace.accountId == null) return { ok: false, reason: 'workspace_not_account_scoped' };
  if (workspace.accountId !== accountId) return { ok: false, reason: 'workspace_belongs_to_other_account' };
  return { ok: true, reason: 'account_matches' };
}

export function scopeWorkspaceToAccount(workspace, accountId) {
  reqString(accountId, 'accountId');
  if (!isRecord(workspace)) throw new TypeError('workspace is required');
  if (workspace.accountId != null && workspace.accountId !== accountId) {
    throw new TypeError('workspace belongs to another account; refusing to re-scope');
  }
  return { ...workspace, accountId };
}

// ---------- Worker: anti-starvation, lease clock, async store ----------

/**
 * Pick the next runnable due job. Blocked external jobs are skipped (never
 * head-of-line blocking later runnable jobs), and waiting time ages a job
 * ahead of newer ones so nothing starves: order by runAt bucketed to
 * `agingWindowMs`, then createdAt.
 */
export function selectNextRunnableJob(jobs, { at, isBlocked = () => false, agingWindowMs = 60_000 } = {}) {
  const when = Date.parse(nowIso(at));
  const due = (Array.isArray(jobs) ? jobs : [])
    .filter((j) => isRecord(j) && j.status === 'queued' && Date.parse(j.runAt) <= when && !isBlocked(j));
  due.sort((a, b) => {
    const bucket = Math.floor(Date.parse(a.runAt) / agingWindowMs) - Math.floor(Date.parse(b.runAt) / agingWindowMs);
    return bucket || Date.parse(a.createdAt) - Date.parse(b.createdAt)
      || Date.parse(a.runAt) - Date.parse(b.runAt);
  });
  return due[0] ?? null;
}

/** Lease guard tolerant of small clock skew, fail-closed beyond it. */
export function leaseState(job, { at, maxSkewMs = 30_000 } = {}) {
  if (!isRecord(job) || job.status !== 'running' || !job.leaseExpiresAt) return { state: 'not_running' };
  const when = Date.parse(nowIso(at));
  const expires = Date.parse(job.leaseExpiresAt);
  if (Number.isNaN(expires)) return { state: 'invalid_lease' };
  if (when <= expires) return { state: 'active', msLeft: expires - when };
  if (when - expires <= maxSkewMs) return { state: 'active_within_skew', msLeft: 0 };
  return { state: 'expired', msLeft: 0 };
}

/** Wrap any (sync or async) job store so every method returns a Promise. */
export function wrapAsyncJobStore(store) {
  const methods = ['enqueue', 'get', 'list', 'claimJob', 'claimNext', 'heartbeat',
    'complete', 'fail', 'cancel', 'recoverExpired', 'deadLetters'];
  const wrapped = {};
  for (const m of methods) {
    if (!store || typeof store[m] !== 'function') throw new TypeError(`Job store is missing method: ${m}`);
    wrapped[m] = async (...args) => store[m](...args);
  }
  return Object.freeze(wrapped);
}

// ---------- Executors: allowlists, fingerprint, connection binding ----------

export const EXECUTOR_PAYLOAD_ALLOWLISTS = Object.freeze({
  'whatsapp:send_message': Object.freeze(['to', 'body', 'templateName', 'templateParams']),
  'instagram:publish_post': Object.freeze(['caption', 'mediaUrl', 'mediaType']),
  'facebook:publish_post': Object.freeze(['message', 'link']),
  'email:send_email': Object.freeze(['to', 'subject', 'body']),
  'payments:initiate_payment': Object.freeze(['amount', 'currency', 'payerRef', 'description']),
  'payments:refund_payment': Object.freeze(['paymentRef', 'amount', 'currency', 'reason']),
  'shipping:create_shipment': Object.freeze(['recipientName', 'address', 'parcelWeightKg', 'phone']),
});

/** Reject any payload field outside the allowlist; return the clean copy. */
export function sanitizeExecutorPayload(providerId, action, payload) {
  const allow = EXECUTOR_PAYLOAD_ALLOWLISTS[`${providerId}:${action}`];
  if (!allow) return { ok: false, errors: [`unknown executor action: ${providerId}:${action}`], payload: null };
  if (!isRecord(payload)) return { ok: false, errors: ['payload must be an object'], payload: null };
  const errors = Object.keys(payload).filter((k) => !allow.includes(k))
    .map((k) => `field not allowed for ${providerId}:${action}: ${k}`);
  if (errors.length) return { ok: false, errors, payload: null };
  const clean = {};
  for (const k of allow) if (payload[k] !== undefined) clean[k] = payload[k];
  return { ok: true, errors: [], payload: clean };
}

/** Idempotency fingerprint bound to account + business + exact payload. */
export function idempotencyFingerprint({ accountId, businessId = null, providerId, action, payload }) {
  reqString(accountId, 'accountId'); reqString(providerId, 'providerId'); reqString(action, 'action');
  return `${providerId}:${action}:${fullPayloadHash({ accountId, businessId, providerId, action, payload: payload ?? {} })}`;
}

/** A connection may only act for the account/business it was verified for. */
export function assertConnectionBinding(connectionRecord, { accountId, businessId = null } = {}) {
  if (!isRecord(connectionRecord)) return { ok: false, reason: 'no_connection_record' };
  if (connectionRecord.accountId == null) return { ok: false, reason: 'connection_not_account_bound' };
  if (accountId && connectionRecord.accountId !== accountId) return { ok: false, reason: 'connection_other_account' };
  if (businessId && connectionRecord.businessId != null && connectionRecord.businessId !== businessId) {
    return { ok: false, reason: 'connection_other_business' };
  }
  return { ok: true, reason: 'connection_bound' };
}

// ---------- Sync tombstones + serialized queue ----------

export function createTombstone({ collection, id, at, deletedBy = null } = {}) {
  reqString(collection, 'collection'); reqString(id, 'id');
  return { collection, id, deletedAt: nowIso(at), deletedBy };
}

/** Remove tombstoned records from every collection; newest tombstone wins. */
export function applyTombstones(collections, tombstones) {
  const dead = new Map();
  for (const t of Array.isArray(tombstones) ? tombstones : []) {
    if (!isRecord(t) || !t.collection || !t.id) continue;
    const key = `${t.collection}:${t.id}`;
    if (!dead.has(key) || Date.parse(t.deletedAt) > Date.parse(dead.get(key).deletedAt)) dead.set(key, t);
  }
  const out = {};
  for (const [name, records] of Object.entries(isRecord(collections) ? collections : {})) {
    out[name] = (Array.isArray(records) ? records : [])
      .filter((r) => !(isRecord(r) && dead.has(`${name}:${r.id}`)));
  }
  return out;
}

export function mergeTombstones(a, b) {
  const byKey = new Map();
  for (const t of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!isRecord(t) || !t.collection || !t.id) continue;
    const key = `${t.collection}:${t.id}`;
    if (!byKey.has(key) || Date.parse(t.deletedAt) > Date.parse(byKey.get(key).deletedAt)) byKey.set(key, t);
  }
  return [...byKey.values()].sort((x, y) => Date.parse(x.deletedAt) - Date.parse(y.deletedAt));
}

/** Run async tasks strictly one at a time, in enqueue order. */
export function createSerialQueue() {
  let tail = Promise.resolve();
  let pending = 0;
  return Object.freeze({
    enqueue(task) {
      if (typeof task !== 'function') throw new TypeError('task must be a function');
      pending += 1;
      const run = tail.then(task, task);
      tail = run.then(() => { pending -= 1; }, () => { pending -= 1; });
      return run;
    },
    pendingCount: () => pending,
  });
}

// ---------- Backend: workspace schema, minimal health, proxy rate key ----------

export const WORKSPACE_COLLECTIONS = Object.freeze([
  'opportunities', 'projects', 'tasks', 'notes', 'customers',
  'financeEntries', 'approvals', 'moduleRecords', 'tombstones',
]);

export function validateWorkspacePayload(data, { maxBytes = 1_000_000, maxRecordsPerCollection = 5_000 } = {}) {
  const errors = [];
  if (!isRecord(data)) return { ok: false, errors: ['workspace data must be a JSON object'] };
  let bytes = 0;
  try { bytes = JSON.stringify(data).length; } catch { errors.push('workspace data is not JSON-serializable'); }
  if (bytes > maxBytes) errors.push(`workspace data exceeds ${maxBytes} bytes`);
  for (const key of Object.keys(data)) {
    if (!WORKSPACE_COLLECTIONS.includes(key) && key !== 'accountId' && key !== 'settings') {
      errors.push(`unknown workspace field: ${key}`);
    }
  }
  for (const name of WORKSPACE_COLLECTIONS) {
    const value = data[name];
    if (value === undefined) continue;
    if (name === 'moduleRecords') {
      if (!isRecord(value)) { errors.push('moduleRecords must be an object of record arrays'); continue; }
      for (const [k, v] of Object.entries(value)) {
        if (!Array.isArray(v)) errors.push(`moduleRecords.${k} must be an array`);
        else if (v.length > maxRecordsPerCollection) errors.push(`moduleRecords.${k} exceeds ${maxRecordsPerCollection} records`);
        else if (v.some((r) => !isRecord(r))) errors.push(`moduleRecords.${k} records must be objects`);
      }
      continue;
    }
    if (!Array.isArray(value)) { errors.push(`${name} must be an array`); continue; }
    if (value.length > maxRecordsPerCollection) errors.push(`${name} exceeds ${maxRecordsPerCollection} records`);
    if (value.some((r) => !isRecord(r))) errors.push(`${name} records must be objects`);
  }
  if (data.accountId !== undefined && typeof data.accountId !== 'string') errors.push('accountId must be a string');
  return { ok: errors.length === 0, errors };
}

/** Public health: liveness only — no provider/model/config disclosure. */
export function minimalHealth() {
  return { ok: true, service: 'satoro-gojo-backend' };
}

/**
 * Rate-limit identity. X-Forwarded-For is honoured ONLY when the immediate
 * peer is a trusted proxy; otherwise a spoofed header cannot mint fresh
 * rate-limit buckets.
 */
export function proxyAwareClientKey({ remoteAddress, headers = {}, trustedProxies = [] } = {}) {
  const remote = typeof remoteAddress === 'string' && remoteAddress ? remoteAddress : 'unknown';
  if (!trustedProxies.includes(remote)) return remote;
  const forwarded = headers['x-forwarded-for'];
  const first = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '';
  return first || remote;
}

export const HARDENING_STATUS = Object.freeze({
  status: 'NOT DONE',
  implemented: Object.freeze([
    'full-payload single-use approval binding', 'owner != requester',
    'account-scoped store keys + workspace account assertion',
    'worker anti-starvation selection', 'lease clock-skew guard', 'async store adapter',
    'executor payload allowlists', 'account/business idempotency fingerprint',
    'connection account/business binding', 'sync tombstones', 'serialized sync queue',
    'workspace schema validation', 'minimal public health', 'proxy-aware rate-limit key',
  ]),
  stillBlocked: Object.freeze([
    'server-side approval receipt storage/consumption + signing secret',
    'persistent worker deployment (Render/Supabase) + SKIP LOCKED claim in production',
    'official Meta/WhatsApp/payment accounts + backend secrets',
    'Supabase env on Render + live login/AI/two-device sync verification',
    'Expo/EAS token + APK build + TECNO device test',
  ]),
});
