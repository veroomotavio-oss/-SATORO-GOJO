// Voice / push / alarm / calendar / file / customer-portal capability layer.
//
// Pure, dependency-free models only. This module NEVER records audio, speaks,
// sends a push, rings an alarm, syncs a calendar, uploads a file, or hosts a
// portal. It answers three questions honestly:
//   1. What does this platform/build/permission set allow attempting?
//   2. If an action is blocked, what is the exact owner action that unblocks it?
//   3. What are the validated data models (calendar events, reminders, file
//      metadata, portal access) a platform adapter / backend must use?
// "ready_to_attempt" is not "delivered" and not "tested": a capability is
// `verified` only with recorded passed evidence from a real device/host.
// Portal tokens: only a SHA-256 hash is ever stored in a record. The raw
// token is transient input (shown to the customer once by the caller).

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const reqString = (v, name) => {
  if (typeof v !== 'string' || v.trim().length === 0) throw new TypeError(`${name} is required`);
  return v.trim();
};
const iso = (v, name = 'date') => {
  const d = new Date(v ?? Date.now());
  if (Number.isNaN(d.getTime())) throw new TypeError(`A valid ${name} is required`);
  return d.toISOString();
};
const parseMs = (v) => (typeof v === 'string' || v instanceof Date || typeof v === 'number' ? Date.parse(v) : NaN);

// ---------------------------------------------------------------- SHA-256
// Small synchronous SHA-256 so hashing works identically in Node, web and
// React Native/Hermes without a native module. Suitable ONLY for hashing
// high-entropy random tokens (portal links). Never use it for passwords.
const SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;

export function sha256Hex(text) {
  if (typeof text !== 'string') throw new TypeError('sha256Hex requires a string');
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));
  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  for (let chunk = 0; chunk < padded.length; chunk += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(chunk + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + SHA_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) >>> 0);
  }
  return h.map((v) => v.toString(16).padStart(8, '0')).join('');
}

/** Constant-time-ish comparison for equal-length hex hashes. */
export function hashesEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ------------------------------------------------------- capability model
export const PLATFORMS = Object.freeze(['android', 'ios', 'web', 'unknown']);
export const PERMISSION_STATES = Object.freeze(['granted', 'denied', 'undetermined', 'blocked', 'unavailable']);
export const CAPABILITY_IDS = Object.freeze([
  'voice_wake', 'voice_tap_to_talk', 'spoken_briefing',
  'push_notifications', 'alarm_alerts', 'calendar', 'file_storage', 'customer_portal', 'phone_call',
]);

const cap = (id, label, actions) => Object.freeze({ id, label, actions: Object.freeze(actions) });
export const CAPABILITY_DEFINITIONS = Object.freeze([
  cap('voice_wake', 'Voice wake word', ['start_wake_listening']),
  cap('voice_tap_to_talk', 'Tap-to-talk voice input', ['start_dictation']),
  cap('spoken_briefing', 'Spoken briefing', ['speak_briefing']),
  cap('push_notifications', 'Push / local notifications', ['schedule_local_notification', 'send_remote_push']),
  cap('alarm_alerts', 'Alarm-style approval alerts', ['schedule_alarm']),
  cap('calendar', 'Calendar / reminders / meeting booking', ['create_internal_event', 'sync_to_device_calendar', 'send_meeting_invite']),
  cap('file_storage', 'File storage', ['validate_file_metadata', 'pick_file', 'upload_file', 'share_file_with_customer']),
  cap('customer_portal', 'Customer portal', ['preview_portal_view', 'create_portal_access', 'share_portal_link']),
  cap('phone_call', 'Real phone call by assistant', ['place_phone_call']),
]);
export const getCapabilityDefinition = (id) => CAPABILITY_DEFINITIONS.find((c) => c.id === id) ?? null;

/**
 * Environment descriptor supplied by a platform adapter (never secrets):
 * {
 *   platform: 'android'|'ios'|'web',
 *   isPhysicalDevice: bool, nativeBuild: bool (false in Expo Go / plain web),
 *   secureContext: bool (web https/localhost),
 *   features: { microphone, speechRecognition, speechSynthesis, wakeWordEngine,
 *               notifications, exactAlarm, calendar, filePicker, serviceWorker, webPush },
 *   permissions: { microphone, notifications, calendar, exactAlarm, files },
 *   backend: { pushConfigured, calendarConnected, fileStorageConfigured,
 *              portalHosted, portalOriginHttps, telephonyConfigured },
 *   ownerApprovals: { phoneCallApproved, meetingInviteApproved }
 * }
 * Missing values default to false / 'unavailable' — absence never means yes.
 */
export function normalizeEnvironment(env = {}) {
  const e = isRecord(env) ? env : {};
  const boolMap = (src, keys) => Object.fromEntries(keys.map((k) => [k, isRecord(src) && src[k] === true]));
  const permissions = {};
  for (const key of ['microphone', 'notifications', 'calendar', 'exactAlarm', 'files']) {
    const v = isRecord(e.permissions) ? e.permissions[key] : undefined;
    permissions[key] = PERMISSION_STATES.includes(v) ? v : 'unavailable';
  }
  return Object.freeze({
    platform: PLATFORMS.includes(e.platform) ? e.platform : 'unknown',
    isPhysicalDevice: e.isPhysicalDevice === true,
    nativeBuild: e.nativeBuild === true,
    secureContext: e.secureContext === true,
    features: Object.freeze(boolMap(e.features, [
      'microphone', 'speechRecognition', 'speechSynthesis', 'wakeWordEngine',
      'notifications', 'exactAlarm', 'calendar', 'filePicker', 'serviceWorker', 'webPush',
    ])),
    permissions: Object.freeze(permissions),
    backend: Object.freeze(boolMap(e.backend, [
      'pushConfigured', 'calendarConnected', 'fileStorageConfigured',
      'portalHosted', 'portalOriginHttps', 'telephonyConfigured',
    ])),
    ownerApprovals: Object.freeze(boolMap(e.ownerApprovals, ['phoneCallApproved', 'meetingInviteApproved'])),
  });
}

const blocker = (code, ownerAction, detail) => Object.freeze({ code, ownerAction, detail });

function permissionBlocker(permission, label, platform) {
  if (permission === 'granted') return null;
  if (permission === 'undetermined') {
    return blocker('permission_undetermined',
      `Tap "Allow" when ${platform === 'web' ? 'the browser' : 'the phone'} asks for ${label} permission, then try again.`,
      `${label} permission has not been decided yet.`);
  }
  if (permission === 'denied' || permission === 'blocked') {
    const where = platform === 'web'
      ? `Open the browser site settings for this site and set ${label} to Allow, then reload.`
      : platform === 'ios'
        ? `Open iPhone Settings > SATORO GOJO and turn on ${label}, then return to the app.`
        : `Open phone Settings > Apps > SATORO GOJO > Permissions and set ${label} to Allow, then return to the app.`;
    return blocker(permission === 'blocked' ? 'permission_blocked' : 'permission_denied', where,
      `${label} permission is ${permission}; the app cannot re-ask by itself.`);
  }
  return blocker('permission_unavailable',
    `Install/open SATORO GOJO on a device or browser that offers ${label}, then grant the permission.`,
    `${label} permission is unavailable in this environment.`);
}

const nativeBuildBlocker = (what) => blocker('native_build_required',
  `Install the SATORO GOJO development/production Android build (not Expo Go), then open ${what} again.`,
  'This needs native code that Expo Go / a plain web page does not include.');
const physicalBlocker = blocker('physical_device_required',
  'Install the build on the real phone and test there; an emulator result does not count.',
  'Wake word, alarms and push must be proven on physical hardware.');
const unsupportedBlocker = (what, platform) => blocker('platform_unsupported',
  `Use the Android app for ${what}; it is not available on ${platform}.`,
  `${what} is not supported on ${platform} by this design.`);

/** Blockers for one action. Empty array = caller may attempt it via an adapter. */
function actionBlockers(env, capabilityId, action) {
  const b = [];
  const add = (x) => { if (x) b.push(x); };
  const { platform, features: f, permissions: p, backend } = env;

  switch (`${capabilityId}:${action}`) {
    case 'voice_wake:start_wake_listening':
      if (platform !== 'android') add(unsupportedBlocker('voice wake word', platform));
      if (!env.nativeBuild) add(nativeBuildBlocker('voice wake'));
      if (!f.wakeWordEngine) add(blocker('wake_engine_missing',
        'Add a permitted on-device wake-word engine to the Android build (see docs/CAPABILITIES_PORTAL.md), rebuild, and reinstall.',
        'No wake-word engine is present in this build.'));
      if (!f.microphone) add(blocker('microphone_missing',
        'Use a phone with a working microphone and test wake word on that phone.',
        'No microphone feature reported.'));
      add(permissionBlocker(p.microphone, 'Microphone', platform));
      if (!env.isPhysicalDevice) add(physicalBlocker);
      break;
    case 'voice_tap_to_talk:start_dictation':
      if (!f.speechRecognition) add(blocker('speech_recognition_missing',
        platform === 'web'
          ? 'Use a browser with speech recognition (e.g. Chrome) over HTTPS, or use the Android app.'
          : 'Add speech recognition to the build (see docs/CAPABILITIES_PORTAL.md), rebuild, and reinstall.',
        'No speech-recognition feature reported.'));
      if (!f.microphone) add(blocker('microphone_missing',
        'Use a device with a working microphone, then try dictation again.', 'No microphone feature reported.'));
      if (platform === 'web' && !env.secureContext) add(blocker('secure_context_required',
        'Open SATORO GOJO over HTTPS (or localhost) so the browser allows microphone access.',
        'Browsers only allow microphone access in a secure context.'));
      add(permissionBlocker(p.microphone, 'Microphone', platform));
      break;
    case 'spoken_briefing:speak_briefing':
      if (!f.speechSynthesis) add(blocker('speech_synthesis_missing',
        platform === 'web'
          ? 'Use a browser with text-to-speech, or read the briefing on screen.'
          : 'Add text-to-speech (expo-speech) to the build, rebuild, and reinstall.',
        'No text-to-speech feature reported.'));
      break;
    case 'push_notifications:schedule_local_notification':
      if (!f.notifications) add(blocker('notifications_missing',
        platform === 'web'
          ? 'Use a browser that supports notifications over HTTPS, or use the Android app.'
          : 'Add expo-notifications to the build, rebuild, and reinstall.',
        'No notification feature reported.'));
      if (platform === 'web' && !env.secureContext) add(blocker('secure_context_required',
        'Open SATORO GOJO over HTTPS (or localhost) so the browser allows notifications.',
        'Browsers only allow notifications in a secure context.'));
      add(permissionBlocker(p.notifications, 'Notifications', platform));
      break;
    case 'push_notifications:send_remote_push':
      b.push(...actionBlockers(env, 'push_notifications', 'schedule_local_notification'));
      if (platform !== 'web' && !env.nativeBuild) add(nativeBuildBlocker('push notifications'));
      if (platform === 'web' && !(f.serviceWorker && f.webPush)) add(blocker('web_push_missing',
        'Serve the web app over HTTPS with a service worker and VAPID keys configured on the backend, then re-subscribe.',
        'Web push needs a service worker + Push API; neither is reported.'));
      if (!backend.pushConfigured) add(blocker('push_backend_not_configured',
        'Configure push on the backend/EAS project (Expo push credentials; FCM for Android, APNs for iOS) — credentials stay in EAS/backend secrets, never in app code — then register this device again.',
        'No backend push send path is configured, so nothing can be delivered remotely.'));
      if (platform !== 'web' && !env.isPhysicalDevice) add(physicalBlocker);
      break;
    case 'alarm_alerts:schedule_alarm':
      if (platform !== 'android') add(unsupportedBlocker('alarm-style alerts (use a normal notification instead)', platform));
      if (!env.nativeBuild) add(nativeBuildBlocker('alarm alerts'));
      if (!f.exactAlarm) add(blocker('exact_alarm_missing',
        'Add exact-alarm support to the Android build (see docs/CAPABILITIES_PORTAL.md), rebuild, and reinstall.',
        'No exact-alarm feature reported.'));
      add(permissionBlocker(p.exactAlarm, 'Alarms & reminders', platform));
      add(permissionBlocker(p.notifications, 'Notifications', platform));
      if (!env.isPhysicalDevice) add(physicalBlocker);
      break;
    case 'calendar:create_internal_event':
      break; // Model-only: always allowed, claims no sync/delivery.
    case 'calendar:sync_to_device_calendar':
      if (platform === 'web') add(blocker('device_calendar_web',
        'Download the .ics file and import it into your calendar, or use the Android app for device-calendar sync.',
        'Web has no device calendar to sync to; .ics export is the web route.'));
      if (!f.calendar) add(blocker('calendar_feature_missing',
        'Add expo-calendar to the build, rebuild, and reinstall.', 'No calendar feature reported.'));
      add(permissionBlocker(p.calendar, 'Calendar', platform));
      break;
    case 'calendar:send_meeting_invite':
      if (!backend.calendarConnected) add(blocker('calendar_not_connected',
        'Connect the calendar account through its official OAuth flow on the backend, then send the invite again.',
        'No connected calendar account, so no invite can be sent.'));
      if (!env.ownerApprovals.meetingInviteApproved) add(blocker('owner_approval_required',
        'Approve this exact meeting invite (attendees, time, title) before it is sent.',
        'External invites need explicit owner approval per invite.'));
      break;
    case 'file_storage:validate_file_metadata':
      break; // Model-only.
    case 'file_storage:pick_file':
      if (!f.filePicker) add(blocker('file_picker_missing',
        platform === 'web'
          ? 'Use a browser with a file input, or use the Android app.'
          : 'Add expo-document-picker to the build, rebuild, and reinstall.',
        'No file-picker feature reported.'));
      break;
    case 'file_storage:upload_file':
      if (!backend.fileStorageConfigured) add(blocker('file_storage_not_configured',
        'Configure private, owner-scoped file storage on the backend (private bucket + signed upload URLs; see docs/CAPABILITIES_PORTAL.md), then upload again.',
        'No file storage is configured, so the file has nowhere private to go.'));
      break;
    case 'file_storage:share_file_with_customer':
      if (!backend.fileStorageConfigured) add(blocker('file_storage_not_configured',
        'Configure private file storage with signed, expiring download URLs before sharing any file with a customer.',
        'Sharing needs stored files plus expiring signed URLs.'));
      if (!backend.portalHosted) add(blocker('portal_not_hosted',
        'Host the customer portal over HTTPS (see docs/CAPABILITIES_PORTAL.md) before sharing files with customers.',
        'No hosted portal exists to share through.'));
      break;
    case 'customer_portal:preview_portal_view':
    case 'customer_portal:create_portal_access':
      break; // Local model/preview only; creating a record shares nothing.
    case 'customer_portal:share_portal_link':
      if (!backend.portalHosted) add(blocker('portal_not_hosted',
        'Deploy the portal + backend over HTTPS (spec in docs/CAPABILITIES_PORTAL.md), set the portal origin, then share the link.',
        'The portal is not hosted, so a shared link would go nowhere.'));
      if (!backend.portalOriginHttps) add(blocker('portal_https_required',
        'Serve the portal over HTTPS only, then share the link; never share a portal link over plain HTTP.',
        'Portal links carry access tokens and require HTTPS.'));
      break;
    case 'phone_call:place_phone_call':
      if (!backend.telephonyConfigured) add(blocker('telephony_not_configured',
        'Choose and approve a telephony route first (paid provider or device dialer; owner approval required before any spend), then configure it on the backend.',
        'Real phone calls are a later, paid/approved step — not configured.'));
      if (!env.ownerApprovals.phoneCallApproved) add(blocker('owner_approval_required',
        'Approve this exact phone call (number, purpose, script) before it is placed.',
        'Every assistant phone call needs explicit owner approval.'));
      break;
    default:
      throw new TypeError(`Unknown capability action: ${capabilityId}:${action}`);
  }
  // De-duplicate identical blockers (e.g. permission checks repeated).
  return [...new Map(b.map((x) => [x.code + x.ownerAction, x])).values()];
}

function evidenceOk(evidence) {
  return isRecord(evidence) && evidence.passed === true
    && typeof evidence.testedOn === 'string' && evidence.testedOn.trim().length > 0
    && !Number.isNaN(parseMs(evidence.testedAt));
}

/**
 * Detect every capability for an environment.
 * state: 'ready_to_attempt' | 'partially_available' | 'blocked'
 * verified: true only when every action is unblocked AND passed evidence exists.
 * deliveryClaim is always false here — detection proves nothing was delivered.
 */
export function detectCapabilities(environment = {}, evidenceByCapability = {}) {
  const env = normalizeEnvironment(environment);
  return CAPABILITY_DEFINITIONS.map((def) => {
    const actions = {};
    for (const action of def.actions) {
      const blockers = actionBlockers(env, def.id, action);
      actions[action] = Object.freeze({
        action,
        allowed: blockers.length === 0,
        blockers: Object.freeze(blockers),
        ownerAction: blockers[0]?.ownerAction ?? null,
      });
    }
    const allowedCount = Object.values(actions).filter((a) => a.allowed).length;
    const state = allowedCount === def.actions.length ? 'ready_to_attempt'
      : allowedCount > 0 ? 'partially_available' : 'blocked';
    const evidence = isRecord(evidenceByCapability) ? evidenceByCapability[def.id] : null;
    const verified = state === 'ready_to_attempt' && evidenceOk(evidence);
    const firstBlocker = Object.values(actions).find((a) => !a.allowed)?.blockers[0] ?? null;
    return Object.freeze({
      id: def.id, label: def.label, platform: env.platform, state,
      verified,
      label_detail: verified
        ? `${def.label} — tested on ${evidence.testedOn}`
        : state === 'ready_to_attempt'
          ? `${def.label} — ready to attempt, not yet tested on a real device/host`
          : `${def.label} — ${state === 'blocked' ? 'blocked' : 'partially available'}: ${firstBlocker?.detail ?? ''}`,
      permissions: env.permissions,
      actions: Object.freeze(actions),
      nextOwnerAction: firstBlocker?.ownerAction ?? (verified ? null
        : `Test ${def.label} on the real device/host and record passed evidence before advertising it.`),
      deliveryClaim: false,
    });
  });
}

export function getCapabilityState(environment, capabilityId, evidence = null) {
  if (!getCapabilityDefinition(capabilityId)) throw new TypeError(`Unknown capability: ${capabilityId}`);
  return detectCapabilities(environment, { [capabilityId]: evidence }).find((c) => c.id === capabilityId);
}

/**
 * Gate one action. Blocked results carry the exact owner action.
 * Allowed means "an adapter may attempt this" — this module performs nothing.
 */
export function gateCapabilityAction({ capabilityId, action, environment = {} } = {}) {
  const def = getCapabilityDefinition(capabilityId);
  if (!def) throw new TypeError(`Unknown capability: ${capabilityId}`);
  if (!def.actions.includes(action)) throw new TypeError(`Unknown action ${action} for ${capabilityId}`);
  const env = normalizeEnvironment(environment);
  const blockers = actionBlockers(env, capabilityId, action);
  const allowed = blockers.length === 0;
  return Object.freeze({
    capabilityId, action, platform: env.platform,
    status: allowed ? 'allowed' : 'blocked',
    allowed,
    blockers: Object.freeze(blockers),
    ownerAction: blockers[0]?.ownerAction ?? null,
    message: allowed
      ? `${def.label}: ${action} may be attempted by the platform adapter. Nothing has been delivered yet.`
      : `${def.label}: ${action} is blocked. Owner action: ${blockers[0].ownerAction}`,
    performsAction: false,
    deliveryClaim: false,
  });
}

/** Split briefing text into speakable chunks (adapter feeds these to TTS). */
export function chunkSpeechText(text, maxChars = 220) {
  if (typeof text !== 'string' || text.trim().length === 0) return [];
  if (!Number.isInteger(maxChars) || maxChars < 40) throw new TypeError('maxChars must be an integer >= 40');
  const sentences = text.trim().replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [];
  const chunks = [];
  let current = '';
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length > maxChars) {
      if (current) { chunks.push(current); current = ''; }
      for (let i = 0; i < sentence.length; i += maxChars) chunks.push(sentence.slice(i, i + maxChars));
    } else if ((current + ' ' + sentence).trim().length <= maxChars) {
      current = (current + ' ' + sentence).trim();
    } else { chunks.push(current); current = sentence; }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Notification/alarm plan. A plan is not a scheduled notification:
 * scheduled/delivered stay false until an adapter records real evidence.
 */
export function createNotificationPlan({ id, kind = 'approval', title, body = '', fireAt, environment = {} } = {}) {
  reqString(id, 'notification id'); reqString(title, 'notification title');
  if (!['approval', 'reminder', 'alarm', 'info'].includes(kind)) throw new TypeError('kind must be approval, reminder, alarm or info');
  const gate = kind === 'alarm'
    ? gateCapabilityAction({ capabilityId: 'alarm_alerts', action: 'schedule_alarm', environment })
    : gateCapabilityAction({ capabilityId: 'push_notifications', action: 'schedule_local_notification', environment });
  return Object.freeze({
    id, kind, title: title.trim(), body: typeof body === 'string' ? body.slice(0, 500) : '',
    fireAt: fireAt == null ? null : iso(fireAt, 'fireAt'),
    status: gate.allowed ? 'ready_to_schedule' : 'blocked',
    ownerAction: gate.ownerAction, blockers: gate.blockers,
    scheduled: false, delivered: false, deliveryClaim: false,
  });
}

// ------------------------------------------------------------- calendar
export const REMINDER_MAX_MINUTES_BEFORE = 40_320; // 4 weeks
const validTimezone = (tz) => {
  if (typeof tz !== 'string' || !tz) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCalendarEvent(event) {
  const errors = [];
  if (!isRecord(event)) return { ok: false, errors: ['event must be an object'] };
  for (const field of ['id', 'businessId', 'title']) {
    if (typeof event[field] !== 'string' || !event[field].trim()) errors.push(`${field} is required`);
  }
  const start = parseMs(event.startsAt); const end = parseMs(event.endsAt);
  if (Number.isNaN(start)) errors.push('startsAt must be a valid date');
  if (Number.isNaN(end)) errors.push('endsAt must be a valid date');
  if (!Number.isNaN(start) && !Number.isNaN(end) && end <= start) errors.push('endsAt must be after startsAt');
  if (!Number.isNaN(start) && !Number.isNaN(end) && end - start > 7 * 86_400_000) errors.push('event longer than 7 days is not supported');
  if (!validTimezone(event.timezone ?? 'UTC')) errors.push(`timezone must be an IANA name, got: ${event.timezone}`);
  if (event.status != null && !['scheduled', 'cancelled', 'completed'].includes(event.status)) errors.push('status must be scheduled, cancelled or completed');
  if (event.source != null && !['internal', 'device', 'external'].includes(event.source)) errors.push('source must be internal, device or external');
  const reminders = event.remindersMinutesBefore ?? [];
  if (!Array.isArray(reminders)) errors.push('remindersMinutesBefore must be an array');
  else {
    for (const r of reminders) {
      if (!Number.isInteger(r) || r < 0 || r > REMINDER_MAX_MINUTES_BEFORE) {
        errors.push(`reminder offset must be an integer 0-${REMINDER_MAX_MINUTES_BEFORE} minutes, got: ${r}`);
      }
    }
    if (new Set(reminders).size !== reminders.length) errors.push('reminder offsets must be unique');
  }
  if (event.attendees != null) {
    if (!Array.isArray(event.attendees)) errors.push('attendees must be an array');
    else for (const a of event.attendees) {
      if (!isRecord(a) || (a.email != null && !EMAIL_RE.test(a.email))) errors.push('each attendee needs a valid email if given');
    }
  }
  if (event.recurrence != null) {
    const r = event.recurrence;
    if (!isRecord(r) || !['none', 'daily', 'weekly', 'monthly'].includes(r.freq)) errors.push('recurrence.freq must be none, daily, weekly or monthly');
    else if (r.freq !== 'none' && Number.isNaN(parseMs(r.until))) errors.push('recurring events require a valid recurrence.until');
    else if (r.freq !== 'none' && !Number.isNaN(start) && parseMs(r.until) < start) errors.push('recurrence.until must not be before startsAt');
  }
  return { ok: errors.length === 0, errors };
}

export function createCalendarEvent(input = {}) {
  const event = {
    id: input.id, businessId: input.businessId, title: typeof input.title === 'string' ? input.title.trim() : input.title,
    startsAt: Number.isNaN(parseMs(input.startsAt)) ? input.startsAt : iso(input.startsAt),
    endsAt: Number.isNaN(parseMs(input.endsAt)) ? input.endsAt : iso(input.endsAt),
    timezone: input.timezone ?? 'UTC',
    location: typeof input.location === 'string' ? input.location.trim() : null,
    notes: typeof input.notes === 'string' ? input.notes.slice(0, 2000) : null,
    attendees: Array.isArray(input.attendees)
      ? input.attendees.map((a) => ({ name: a?.name ?? null, email: a?.email ?? null, inviteStatus: 'not_sent' })) : [],
    remindersMinutesBefore: [...(input.remindersMinutesBefore ?? [60])].sort((x, y) => y - x),
    recurrence: input.recurrence ?? { freq: 'none', until: null },
    source: input.source ?? 'internal',
    externalRef: typeof input.externalRef === 'string' ? input.externalRef : null,
    status: 'scheduled',
    syncState: 'internal_only', // adapter must record real sync; never assumed
    inviteState: 'not_sent',
    createdAt: iso(input.createdAt),
  };
  const { ok, errors } = validateCalendarEvent(event);
  if (!ok) throw new TypeError(`Invalid calendar event: ${errors.join('; ')}`);
  return Object.freeze(event);
}

export function cancelCalendarEvent(event, at) {
  const { ok, errors } = validateCalendarEvent(event);
  if (!ok) throw new TypeError(`Invalid calendar event: ${errors.join('; ')}`);
  return Object.freeze({ ...event, status: 'cancelled', cancelledAt: iso(at) });
}

export function rescheduleCalendarEvent(event, { startsAt, endsAt } = {}) {
  const next = { ...event, startsAt: iso(startsAt, 'startsAt'), endsAt: iso(endsAt, 'endsAt'), status: 'scheduled', syncState: 'internal_only' };
  const { ok, errors } = validateCalendarEvent(next);
  if (!ok) throw new TypeError(`Invalid calendar event: ${errors.join('; ')}`);
  return Object.freeze(next);
}

/** Reminder fire times for an event. Model only: nothing is OS-scheduled. */
export function reminderSchedule(event) {
  const { ok, errors } = validateCalendarEvent(event);
  if (!ok) throw new TypeError(`Invalid calendar event: ${errors.join('; ')}`);
  if (event.status === 'cancelled') return [];
  const start = parseMs(event.startsAt);
  return [...(event.remindersMinutesBefore ?? [])]
    .sort((a, b) => b - a)
    .map((minutesBefore) => Object.freeze({
      eventId: event.id, minutesBefore,
      fireAt: new Date(start - minutesBefore * 60_000).toISOString(),
      status: 'model_only', osScheduled: false, delivered: false,
    }));
}

export function createReminder({ id, businessId, title, fireAt, timezone = 'UTC', repeat = 'none' } = {}) {
  reqString(id, 'reminder id'); reqString(businessId, 'businessId'); reqString(title, 'reminder title');
  if (!['none', 'daily', 'weekly'].includes(repeat)) throw new TypeError('repeat must be none, daily or weekly');
  if (!validTimezone(timezone)) throw new TypeError(`timezone must be an IANA name, got: ${timezone}`);
  return Object.freeze({
    id, businessId, title: title.trim(), fireAt: iso(fireAt, 'fireAt'), timezone, repeat,
    status: 'model_only', osScheduled: false, delivered: false,
  });
}

export function dueReminders(events, at, withinMinutes = 60) {
  const when = parseMs(iso(at));
  if (!Number.isFinite(withinMinutes) || withinMinutes < 0) throw new TypeError('withinMinutes must be >= 0');
  const due = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (!validateCalendarEvent(event).ok || event.status === 'cancelled') continue;
    for (const r of reminderSchedule(event)) {
      const fire = parseMs(r.fireAt);
      if (fire <= when && when - fire <= withinMinutes * 60_000) due.push({ ...r, title: event.title });
    }
  }
  return due.sort((a, b) => parseMs(a.fireAt) - parseMs(b.fireAt));
}

export function findCalendarConflicts(events) {
  const list = (Array.isArray(events) ? events : [])
    .filter((e) => validateCalendarEvent(e).ok && e.status !== 'cancelled')
    .sort((a, b) => parseMs(a.startsAt) - parseMs(b.startsAt));
  const conflicts = [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (parseMs(list[j].startsAt) >= parseMs(list[i].endsAt)) break;
      conflicts.push(Object.freeze({ aId: list[i].id, bId: list[j].id }));
    }
  }
  return conflicts;
}

/** Free meeting slots in a window. Proposals only — nothing is booked. */
export function proposeMeetingSlots({ windowStart, windowEnd, durationMinutes, existingEvents = [], bufferMinutes = 0, maxSlots = 10 } = {}) {
  const start = parseMs(iso(windowStart, 'windowStart')); const end = parseMs(iso(windowEnd, 'windowEnd'));
  if (end <= start) throw new TypeError('windowEnd must be after windowStart');
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) throw new TypeError('durationMinutes must be 5-480');
  if (!Number.isInteger(bufferMinutes) || bufferMinutes < 0 || bufferMinutes > 240) throw new TypeError('bufferMinutes must be 0-240');
  const busy = (Array.isArray(existingEvents) ? existingEvents : [])
    .filter((e) => validateCalendarEvent(e).ok && e.status !== 'cancelled')
    .map((e) => [parseMs(e.startsAt) - bufferMinutes * 60_000, parseMs(e.endsAt) + bufferMinutes * 60_000])
    .sort((a, b) => a[0] - b[0]);
  const slots = [];
  let cursor = start;
  const step = durationMinutes * 60_000;
  while (cursor + step <= end && slots.length < maxSlots) {
    const clash = busy.find(([bs, be]) => cursor < be && cursor + step > bs);
    if (clash) { cursor = clash[1]; continue; }
    slots.push(Object.freeze({
      startsAt: new Date(cursor).toISOString(), endsAt: new Date(cursor + step).toISOString(),
      status: 'proposed_only', booked: false,
    }));
    cursor += step;
  }
  return slots;
}

const icsEscape = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (v) => iso(v).replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** RFC 5545 .ics text (web calendar route). Generating text sends nothing. */
export function toICalendar(event, { dtstamp, prodId = '-//SATORO GOJO//Capabilities//EN' } = {}) {
  const { ok, errors } = validateCalendarEvent(event);
  if (!ok) throw new TypeError(`Invalid calendar event: ${errors.join('; ')}`);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${prodId}`, 'BEGIN:VEVENT',
    `UID:${icsEscape(event.id)}@satoro-gojo`, `DTSTAMP:${icsDate(dtstamp ?? event.createdAt)}`,
    `DTSTART:${icsDate(event.startsAt)}`, `DTEND:${icsDate(event.endsAt)}`,
    `SUMMARY:${icsEscape(event.title)}`,
  ];
  if (event.location) lines.push(`LOCATION:${icsEscape(event.location)}`);
  if (event.notes) lines.push(`DESCRIPTION:${icsEscape(event.notes)}`);
  if (event.status === 'cancelled') lines.push('STATUS:CANCELLED');
  for (const minutesBefore of event.remindersMinutesBefore ?? []) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:-PT${minutesBefore}M`,
      `DESCRIPTION:${icsEscape(event.title)}`, 'END:VALARM');
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

// ----------------------------------------------------------------- files
export const FILE_CATEGORIES = Object.freeze(['contract', 'receipt', 'photo', 'deliverable', 'invoice', 'other']);
export const FILE_MAX_BYTES = 25 * 1024 * 1024;
const MIME_BY_EXT = Object.freeze({
  pdf: ['application/pdf'], png: ['image/png'], jpg: ['image/jpeg'], jpeg: ['image/jpeg'],
  webp: ['image/webp'], gif: ['image/gif'], txt: ['text/plain'], csv: ['text/csv'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  mp4: ['video/mp4'], mp3: ['audio/mpeg'], zip: ['application/zip'],
});
const BLOCKED_EXT = new Set(['exe', 'bat', 'cmd', 'sh', 'ps1', 'msi', 'apk', 'jar', 'com', 'scr', 'dll', 'js', 'html', 'htm', 'svg']);

export function sanitizeFileName(name) {
  if (typeof name !== 'string') return '';
  const base = name.split(/[\\/]/).pop().trim().replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, ' ');
  return base.replace(/^\.+/, '').slice(0, 180);
}

export function validateFileMetadata(file, { maxBytes = FILE_MAX_BYTES } = {}) {
  const errors = [];
  if (!isRecord(file)) return { ok: false, errors: ['file metadata must be an object'] };
  for (const field of ['id', 'businessId']) {
    if (typeof file[field] !== 'string' || !file[field].trim()) errors.push(`${field} is required`);
  }
  const name = sanitizeFileName(file.name);
  if (!name || name !== (typeof file.name === 'string' ? file.name.trim() : '')) {
    errors.push('name must be a plain file name with no path separators or unsafe characters');
  }
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  if (!ext) errors.push('name must include a file extension');
  if (BLOCKED_EXT.has(ext)) errors.push(`file type .${ext} is not allowed`);
  if (ext && !BLOCKED_EXT.has(ext) && !MIME_BY_EXT[ext]) errors.push(`file type .${ext} is not in the allowlist`);
  if (ext && MIME_BY_EXT[ext] && file.mimeType != null && !MIME_BY_EXT[ext].includes(file.mimeType)) {
    errors.push(`mimeType ${file.mimeType} does not match extension .${ext}`);
  }
  if (!Number.isInteger(file.sizeBytes) || file.sizeBytes <= 0) errors.push('sizeBytes must be a positive integer');
  else if (file.sizeBytes > maxBytes) errors.push(`sizeBytes exceeds the ${maxBytes}-byte limit`);
  if (file.category != null && !FILE_CATEGORIES.includes(file.category)) errors.push(`category must be one of: ${FILE_CATEGORIES.join(', ')}`);
  if (file.sha256 != null && !/^[0-9a-f]{64}$/.test(file.sha256)) errors.push('sha256 must be 64 lowercase hex characters');
  if (file.visibility != null && !['private', 'business', 'customer'].includes(file.visibility)) errors.push('visibility must be private, business or customer');
  if (file.visibility === 'customer' && !file.customerId) errors.push('customer-visible files require a customerId');
  if (file.storageRef != null) {
    if (typeof file.storageRef !== 'string' || !file.storageRef.trim()) errors.push('storageRef must be a non-empty string');
    else if (/^https?:\/\//i.test(file.storageRef)) errors.push('storageRef must be an internal object key, not a URL (signed URLs are generated per download)');
    else if (/(token|secret|password|api[_-]?key)=/i.test(file.storageRef)) errors.push('storageRef must not contain credentials');
    else if (file.storageRef.includes('..')) errors.push('storageRef must not contain path traversal');
  }
  return { ok: errors.length === 0, errors };
}

export function createFileRecord(input = {}) {
  const record = {
    id: input.id, businessId: input.businessId,
    name: typeof input.name === 'string' ? input.name.trim() : input.name,
    mimeType: input.mimeType ?? null, sizeBytes: input.sizeBytes,
    category: input.category ?? 'other',
    customerId: input.customerId ?? null,
    visibility: input.visibility ?? 'private',
    sha256: input.sha256 ?? null,
    storageRef: null, // set only by markFileStored with real evidence
    uploadState: 'not_uploaded', contentStored: false,
    createdAt: iso(input.createdAt), storedAt: null,
  };
  const { ok, errors } = validateFileMetadata(record);
  if (!ok) throw new TypeError(`Invalid file metadata: ${errors.join('; ')}`);
  return Object.freeze(record);
}

/** Mark stored only with an internal object key + content hash as evidence. */
export function markFileStored(record, { storageRef, sha256, storedAt } = {}) {
  const next = { ...record, storageRef, sha256, uploadState: 'stored', contentStored: true, storedAt: iso(storedAt) };
  const { ok, errors } = validateFileMetadata(next);
  if (!ok) throw new TypeError(`Cannot mark file stored: ${errors.join('; ')}`);
  if (!storageRef || !sha256) throw new TypeError('Cannot mark file stored without storageRef and sha256 evidence');
  return Object.freeze(next);
}

export function fileAccessDecision(record, actor = {}) {
  const deny = (reason) => Object.freeze({ allowed: false, reason });
  if (!isRecord(record) || validateFileMetadata(record).ok === false) return deny('invalid file record');
  if (!isRecord(actor) || !actor.businessId || actor.businessId !== record.businessId) return deny('different business');
  if (actor.role === 'owner') return Object.freeze({ allowed: true, reason: 'owner of this business' });
  if (actor.role === 'member' && record.visibility !== 'private') return Object.freeze({ allowed: true, reason: 'business member, non-private file' });
  if (actor.role === 'customer' && record.visibility === 'customer'
    && actor.customerId && actor.customerId === record.customerId && record.contentStored) {
    return Object.freeze({ allowed: true, reason: 'customer-scoped portal file' });
  }
  return deny('no access for this actor');
}

// ---------------------------------------------------------------- portal
export const PORTAL_VIEWS = Object.freeze(['demo', 'invoice', 'progress']);
export const PORTAL_TOKEN_MIN_LENGTH = 32;
export const PORTAL_MAX_TTL_HOURS = 24 * 30;

export const hashPortalToken = (token) => {
  if (typeof token !== 'string' || token.length === 0) throw new TypeError('portal token is required');
  return sha256Hex(token);
};

function validateTokenStrength(token) {
  if (typeof token !== 'string' || token.length < PORTAL_TOKEN_MIN_LENGTH) {
    throw new TypeError(`portal token must be at least ${PORTAL_TOKEN_MIN_LENGTH} characters of CSPRNG output (generate 32 random bytes, base64url)`);
  }
  if (!/^[A-Za-z0-9\-_~.]+$/.test(token)) throw new TypeError('portal token must be URL-safe (base64url characters)');
}

/**
 * Create a portal access record. Pass the raw `token` transiently (it is
 * hashed and never stored) or a precomputed `tokenHash` from the backend.
 * The caller shows the raw token/link to the customer exactly once.
 */
export function createPortalAccess(input = {}) {
  reqString(input.id, 'portal access id');
  reqString(input.businessId, 'businessId');
  reqString(input.customerId, 'customerId');
  const views = [...new Set(input.views ?? [])];
  if (views.length === 0 || views.some((v) => !PORTAL_VIEWS.includes(v))) {
    throw new TypeError(`views must be a non-empty subset of: ${PORTAL_VIEWS.join(', ')}`);
  }
  let tokenHash;
  if (input.token != null) {
    validateTokenStrength(input.token);
    tokenHash = hashPortalToken(input.token);
    if (input.tokenHash != null && input.tokenHash !== tokenHash) throw new TypeError('tokenHash does not match token');
  } else if (typeof input.tokenHash === 'string' && /^[0-9a-f]{64}$/.test(input.tokenHash)) {
    tokenHash = input.tokenHash;
  } else {
    throw new TypeError('provide either a raw token (hashed, never stored) or a sha256 tokenHash');
  }
  const createdAt = iso(input.createdAt);
  const ttlHours = input.ttlHours ?? 24 * 7;
  if (!Number.isFinite(ttlHours) || ttlHours <= 0 || ttlHours > PORTAL_MAX_TTL_HOURS) {
    throw new TypeError(`ttlHours must be 1-${PORTAL_MAX_TTL_HOURS}`);
  }
  const expiresAt = input.expiresAt != null ? iso(input.expiresAt, 'expiresAt')
    : new Date(parseMs(createdAt) + ttlHours * 3_600_000).toISOString();
  if (parseMs(expiresAt) <= parseMs(createdAt)) throw new TypeError('expiresAt must be after createdAt');
  if (parseMs(expiresAt) - parseMs(createdAt) > PORTAL_MAX_TTL_HOURS * 3_600_000) {
    throw new TypeError(`portal access may live at most ${PORTAL_MAX_TTL_HOURS} hours; rotate instead of extending`);
  }
  const maxUses = input.maxUses ?? null;
  if (maxUses != null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000)) throw new TypeError('maxUses must be 1-1000 or null');
  return Object.freeze({
    id: input.id, businessId: input.businessId, customerId: input.customerId,
    views: Object.freeze(views), tokenHash, // hashed only — raw token never stored
    createdAt, expiresAt, maxUses, useCount: 0,
    revokedAt: null, lastUsedAt: null,
    hosted: false, linkShared: false, // caller records real hosting/sharing separately
  });
}

export function portalAccessStatus(record, at) {
  if (!isRecord(record) || !/^[0-9a-f]{64}$/.test(record.tokenHash ?? '')) return 'invalid';
  if (record.revokedAt) return 'revoked';
  if (!Number.isFinite(parseMs(record.expiresAt))) return 'invalid';
  if (parseMs(iso(at)) >= parseMs(record.expiresAt)) return 'expired'; // expiry is exclusive
  if (record.maxUses != null && record.useCount >= record.maxUses) return 'exhausted';
  return 'active';
}

/** Verify a presented token. Pure check — does not consume a use. */
export function verifyPortalAccess(record, { token, at, view, businessId, customerId } = {}) {
  const deny = (reason) => Object.freeze({ allowed: false, reason, views: Object.freeze([]) });
  const status = portalAccessStatus(record, at);
  if (status !== 'active') return deny(`portal access is ${status}`);
  if (typeof token !== 'string' || !hashesEqual(hashPortalToken(token), record.tokenHash)) return deny('token does not match');
  if (businessId != null && businessId !== record.businessId) return deny('different business');
  if (customerId != null && customerId !== record.customerId) return deny('different customer');
  if (view != null && !record.views.includes(view)) return deny(`view not granted: ${view}`);
  return Object.freeze({
    allowed: true, reason: 'active token within scope',
    businessId: record.businessId, customerId: record.customerId, views: record.views,
    expiresAt: record.expiresAt,
  });
}

/** Verify + consume one use. Backend must persist this atomically. */
export function consumePortalAccess(record, attempt = {}) {
  const decision = verifyPortalAccess(record, attempt);
  if (!decision.allowed) return Object.freeze({ decision, record });
  return Object.freeze({
    decision,
    record: Object.freeze({ ...record, useCount: record.useCount + 1, lastUsedAt: iso(attempt.at) }),
  });
}

export function revokePortalAccess(record, at) {
  if (!isRecord(record)) throw new TypeError('portal access record is required');
  return Object.freeze({ ...record, revokedAt: iso(at) });
}

/** Rotate: revoke the old record, mint a fresh one with the same scope. */
export function rotatePortalAccess(record, { id, token, tokenHash, ttlHours, at } = {}) {
  if (id === record.id) throw new TypeError('rotated portal access needs a new id');
  const access = createPortalAccess({
    id, businessId: record.businessId, customerId: record.customerId, views: record.views,
    token, tokenHash, ttlHours, createdAt: at,
  });
  if (access.tokenHash === record.tokenHash) throw new TypeError('rotated portal access needs a new token');
  return Object.freeze({ revoked: revokePortalAccess(record, at), access });
}

const SECRET_FIELD = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|bearer|session|cookie)/i;
function sanitizePortalData(value) {
  if (Array.isArray(value)) return value.map(sanitizePortalData);
  if (isRecord(value)) {
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      if (SECRET_FIELD.test(key)) continue;
      out[key] = sanitizePortalData(v);
    }
    return out;
  }
  return value;
}

/**
 * Build exactly what a customer may see: only granted views, only records
 * matching this business+customer, secret-like fields stripped. Items that
 * do not carry matching businessId/customerId are dropped, never guessed.
 */
export function buildPortalView(record, { at, token, demo = null, invoices = [], progress = [] } = {}) {
  const decision = verifyPortalAccess(record, { token, at });
  if (!decision.allowed) {
    return Object.freeze({ allowed: false, reason: decision.reason, views: Object.freeze({}) });
  }
  const mine = (item) => isRecord(item) && item.businessId === record.businessId && item.customerId === record.customerId;
  const views = {};
  if (record.views.includes('demo')) views.demo = mine(demo) ? sanitizePortalData(demo) : null;
  if (record.views.includes('invoice')) views.invoices = (Array.isArray(invoices) ? invoices : []).filter(mine).map(sanitizePortalData);
  if (record.views.includes('progress')) views.progress = (Array.isArray(progress) ? progress : []).filter(mine).map(sanitizePortalData);
  return Object.freeze({
    allowed: true, businessId: record.businessId, customerId: record.customerId,
    expiresAt: record.expiresAt, views: Object.freeze(views),
  });
}
