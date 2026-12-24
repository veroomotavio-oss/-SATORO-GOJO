// Slice 12 — integrations registry + device capability specs.
// Official routes only. Nothing here connects anything, holds a secret, or
// claims a connection: a provider counts as connected only with recorded
// verification evidence, and connection metadata must never contain secrets.

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const entry = (id, label, officialRoute, approvalCategory) => Object.freeze({
  id, label, officialRoute, approvalCategory,
  officialOnly: true,
  status: 'not_connected', // registry default; real status comes from connectionStatus()
  secretsStoredHere: false,
});

export const INTEGRATION_REGISTRY = Object.freeze([
  entry('whatsapp', 'WhatsApp', 'Official WhatsApp Business Platform / Cloud API with owner-approved number and templates', 'account'),
  entry('instagram', 'Instagram', 'Official Meta Graph API for a professional account, owner OAuth', 'publish'),
  entry('facebook', 'Facebook', 'Official Meta Graph API for a Page the owner manages, owner OAuth', 'publish'),
  entry('email', 'Email', 'Official provider API/OAuth for the owner mailbox (send + triage)', 'account'),
  entry('ecommerce', 'E-commerce store', 'Official store platform API/OAuth for the owner store', 'account'),
  entry('payments', 'Payments (incl. M-Pesa)', 'Official payment provider API (incl. M-Pesa Daraja); manual payment-proof recording until then', 'spend'),
  entry('banking', 'Banking', 'Official bank/open-banking API where available; manual records otherwise', 'account'),
  entry('accounting', 'Accounting', 'Official accounting platform API/OAuth', 'account'),
  entry('shipping', 'Shipping', 'Official courier/shipping provider API', 'spend'),
  entry('crm', 'CRM', 'Official CRM platform API/OAuth', 'account'),
]);

export function getIntegration(id) {
  return INTEGRATION_REGISTRY.find((i) => i.id === id) ?? null;
}

export function listIntegrations(connectionRecords = []) {
  const byId = new Map((Array.isArray(connectionRecords) ? connectionRecords : [])
    .filter(isRecord).map((r) => [r.providerId, r]));
  return INTEGRATION_REGISTRY.map((i) => ({ ...i, connection: connectionStatus(byId.get(i.id) ?? null) }));
}

const SECRET_KEY = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|auth[_-]?header|bearer|session)/i;

/** Reject any metadata that looks like it carries a secret value. */
export function findSecretKeys(value, path = '') {
  const found = [];
  if (Array.isArray(value)) value.forEach((v, i) => found.push(...findSecretKeys(v, `${path}[${i}]`)));
  else if (isRecord(value)) {
    for (const [key, v] of Object.entries(value)) {
      const here = path ? `${path}.${key}` : key;
      if (SECRET_KEY.test(key) && v != null && v !== '' && v !== false) found.push(here);
      found.push(...findSecretKeys(v, here));
    }
  }
  return found;
}

/**
 * Validate owner-recorded connection metadata. Metadata is descriptive only
 * (provider, account label, auth method, dates) — credentials live in the
 * backend secret store / provider OAuth, never in workspace records.
 */
export function validateConnectionMetadata(record) {
  const errors = [];
  if (!isRecord(record)) return { ok: false, errors: ['connection record must be an object'] };
  if (!getIntegration(record.providerId)) errors.push(`unknown providerId: ${record.providerId}`);
  if (!['oauth', 'backend_api_key', 'manual_records'].includes(record.authMethod)) {
    errors.push('authMethod must be oauth, backend_api_key or manual_records');
  }
  if (record.accountLabel != null && typeof record.accountLabel !== 'string') errors.push('accountLabel must be a string');
  for (const key of findSecretKeys(record)) errors.push(`secret-like field must not be stored here: ${key}`);
  if (record.status === 'connected') {
    if (!record.verifiedAt || Number.isNaN(Date.parse(record.verifiedAt))) errors.push('connected status requires a verifiedAt date');
    if (!record.accountLabel) errors.push('connected status requires an accountLabel identifying the connected account');
    if (record.authMethod === 'manual_records') errors.push('manual_records is not a connection; status cannot be connected');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Truthful connection status. Anything short of a validated, verified record
 * is reported as not connected — never "probably connected".
 */
export function connectionStatus(record) {
  if (!isRecord(record)) return { state: 'not_connected', label: 'Not connected', verified: false };
  const { ok } = validateConnectionMetadata(record);
  if (ok && record.status === 'connected') {
    return { state: 'connected', label: `Connected (${record.accountLabel})`, verified: true, verifiedAt: record.verifiedAt };
  }
  if (record.authMethod === 'manual_records') {
    return { state: 'manual_only', label: 'Manual records only — no live connection', verified: false };
  }
  return { state: 'not_connected', label: 'Not connected', verified: false };
}

// ---------- Approved device/app capability specs (status, not claims) ----------

const capability = (id, label, status, requires, note) => Object.freeze({ id, label, status, requires, note });

export const CAPABILITY_SPECS = Object.freeze([
  capability('voice_wake', 'Voice wake word', 'not_implemented',
    ['Android build with microphone permission', 'on-device or permitted wake-word engine', 'physical-device test'],
    'Planned per owner additions; do not advertise until tested on the target phone.'),
  capability('voice_tap_to_talk', 'Tap-to-talk voice input', 'not_implemented',
    ['microphone permission', 'speech-to-text route (free tier first)', 'physical-device test'],
    'Interim voice route before wake word.'),
  capability('spoken_briefing', 'Spoken briefing', 'not_implemented',
    ['text-to-speech on device', 'briefing built from real records only'],
    'Briefing content must cite real records, same rule as analytics.'),
  capability('phone_call', 'Real phone call by assistant', 'planned_later',
    ['owner approval per call', 'telephony provider or device dialer route', 'legal/consent review'],
    'Explicitly "later" in the approved additions.'),
  capability('push_approvals', 'Push approval alerts', 'not_implemented',
    ['push service registration in Android build', 'backend send path', 'device test'],
    'Approval centre binding exists in operations.mjs; delivery does not yet.'),
  capability('alarm_approvals', 'Alarm-style approval alerts', 'not_implemented',
    ['Android exact-alarm permission handling', 'device test on target phone'],
    'For urgent approvals only; respect OS restrictions.'),
  capability('calendar', 'Calendar / reminders / meeting booking', 'not_implemented',
    ['official calendar API/OAuth or on-device calendar permission', 'owner approval for external invites'],
    'Internal reminders can precede external calendar sync.'),
  capability('email_triage', 'Email inbox / support triage', 'not_implemented',
    ['email integration connected via official OAuth', 'human handoff for unsure replies'],
    'Drafts first; sending needs the approval rules in operations.mjs.'),
  capability('file_storage', 'File storage (contracts/receipts/photos/deliverables)', 'not_implemented',
    ['owner-scoped storage with access rules', 'export/backup coverage', 'deletion path'],
    'Files must be covered by backup/export and data-deletion records.'),
  capability('customer_portal', 'Customer portal (demo/invoice/progress)', 'not_implemented',
    ['per-customer scoped access links/accounts', 'no other customer data exposed', 'privacy review'],
    'Approved addition; needs its own security pass before launch.'),
]);

export function getCapability(id) {
  return CAPABILITY_SPECS.find((c) => c.id === id) ?? null;
}

/**
 * A capability is only "available" with recorded test evidence (when, where).
 * Specs alone never make it available.
 */
export function capabilityStatus(id, evidence = null) {
  const spec = getCapability(id);
  if (!spec) return { id, state: 'unknown', label: 'Unknown capability' };
  const tested = isRecord(evidence)
    && typeof evidence.testedAt === 'string' && !Number.isNaN(Date.parse(evidence.testedAt))
    && typeof evidence.testedOn === 'string' && evidence.testedOn.trim().length > 0
    && evidence.passed === true;
  if (tested) return { id, state: 'available', label: `${spec.label} — tested on ${evidence.testedOn}`, spec };
  return { id, state: spec.status, label: `${spec.label} — not yet available`, spec };
}
