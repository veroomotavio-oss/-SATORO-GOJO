import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sha256Hex, hashesEqual, normalizeEnvironment, detectCapabilities, getCapabilityState,
  gateCapabilityAction, chunkSpeechText, createNotificationPlan,
  createCalendarEvent, validateCalendarEvent, cancelCalendarEvent, rescheduleCalendarEvent,
  reminderSchedule, createReminder, dueReminders, findCalendarConflicts, proposeMeetingSlots, toICalendar,
  sanitizeFileName, validateFileMetadata, createFileRecord, markFileStored, fileAccessDecision,
  hashPortalToken, createPortalAccess, portalAccessStatus, verifyPortalAccess,
  consumePortalAccess, revokePortalAccess, rotatePortalAccess, buildPortalView,
} from './capabilities.mjs';

const androidReady = {
  platform: 'android', isPhysicalDevice: true, nativeBuild: true,
  features: { microphone: true, speechRecognition: true, speechSynthesis: true, wakeWordEngine: true, notifications: true, exactAlarm: true, calendar: true, filePicker: true },
  permissions: { microphone: 'granted', notifications: 'granted', calendar: 'granted', exactAlarm: 'granted' },
  backend: { pushConfigured: true, calendarConnected: true, fileStorageConfigured: true, portalHosted: true, portalOriginHttps: true },
  ownerApprovals: { meetingInviteApproved: true },
};
const TOKEN = 'aB3-_xY9kLmNoPqRsTuVwXyZ0123456789abcdEFG'; // 41 chars, test fixture only

test('sha256 matches known vectors; hashesEqual is strict', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(hashesEqual('abcd', 'abcd'), true);
  assert.equal(hashesEqual('abcd', 'abce'), false);
  assert.equal(hashesEqual('abcd', 'abc'), false);
  assert.equal(hashesEqual('', ''), false);
});

test('environment defaults never assume yes', () => {
  const env = normalizeEnvironment({});
  assert.equal(env.platform, 'unknown');
  assert.equal(env.permissions.microphone, 'unavailable');
  assert.equal(env.backend.pushConfigured, false);
  const caps = detectCapabilities({});
  // Model-only actions (internal calendar, metadata, portal preview) still work.
  assert.equal(caps.find((c) => c.id === 'calendar').state, 'partially_available');
  assert.equal(caps.find((c) => c.id === 'voice_wake').state, 'blocked');
  assert.ok(caps.every((c) => c.deliveryClaim === false && c.verified === false));
});

test('fully equipped Android is ready_to_attempt, verified only with evidence', () => {
  const wake = getCapabilityState(androidReady, 'voice_wake');
  assert.equal(wake.state, 'ready_to_attempt');
  assert.equal(wake.verified, false);
  assert.match(wake.nextOwnerAction, /Test Voice wake word on the real device/);
  const tested = getCapabilityState(androidReady, 'voice_wake',
    { passed: true, testedAt: '2026-12-24T10:00:00Z', testedOn: 'TECNO SPARK 10' });
  assert.equal(tested.verified, true);
  assert.equal(tested.nextOwnerAction, null);
  // Evidence cannot verify a blocked capability.
  const blocked = getCapabilityState({ platform: 'web' }, 'voice_wake',
    { passed: true, testedAt: '2026-12-24T10:00:00Z', testedOn: 'TECNO SPARK 10' });
  assert.equal(blocked.verified, false);
});

test('gated actions return blocked with the exact owner action', () => {
  const denied = gateCapabilityAction({
    capabilityId: 'voice_tap_to_talk', action: 'start_dictation',
    environment: { platform: 'android', features: { microphone: true, speechRecognition: true }, permissions: { microphone: 'denied' } },
  });
  assert.equal(denied.status, 'blocked');
  assert.match(denied.ownerAction, /Settings > Apps > SATORO GOJO > Permissions.*Microphone to Allow/);
  assert.equal(denied.performsAction, false);

  const undetermined = gateCapabilityAction({
    capabilityId: 'push_notifications', action: 'schedule_local_notification',
    environment: { platform: 'android', features: { notifications: true }, permissions: { notifications: 'undetermined' } },
  });
  assert.match(undetermined.ownerAction, /Tap "Allow"/);

  const expoGo = gateCapabilityAction({
    capabilityId: 'alarm_alerts', action: 'schedule_alarm',
    environment: { platform: 'android', nativeBuild: false, isPhysicalDevice: true },
  });
  assert.match(expoGo.ownerAction, /development\/production Android build \(not Expo Go\)/);

  const webAlarm = gateCapabilityAction({ capabilityId: 'alarm_alerts', action: 'schedule_alarm', environment: { platform: 'web' } });
  assert.match(webAlarm.ownerAction, /Use the Android app/);

  const call = gateCapabilityAction({ capabilityId: 'phone_call', action: 'place_phone_call', environment: androidReady });
  assert.equal(call.allowed, false); // telephony not configured + no per-call approval
  assert.match(call.ownerAction, /telephony route/);

  assert.throws(() => gateCapabilityAction({ capabilityId: 'nope', action: 'x' }), TypeError);
  assert.throws(() => gateCapabilityAction({ capabilityId: 'calendar', action: 'nope' }), TypeError);
});

test('remote push needs backend; local notification does not', () => {
  const env = { ...androidReady, backend: {} };
  assert.equal(gateCapabilityAction({ capabilityId: 'push_notifications', action: 'schedule_local_notification', environment: env }).allowed, true);
  const remote = gateCapabilityAction({ capabilityId: 'push_notifications', action: 'send_remote_push', environment: env });
  assert.equal(remote.allowed, false);
  assert.match(remote.ownerAction, /Configure push on the backend\/EAS/);
  assert.match(remote.message, /blocked/);
});

test('web voice/push require secure context and features', () => {
  const insecure = gateCapabilityAction({
    capabilityId: 'voice_tap_to_talk', action: 'start_dictation',
    environment: { platform: 'web', secureContext: false, features: { microphone: true, speechRecognition: true }, permissions: { microphone: 'granted' } },
  });
  assert.match(insecure.ownerAction, /HTTPS/);
  const ok = gateCapabilityAction({
    capabilityId: 'spoken_briefing', action: 'speak_briefing',
    environment: { platform: 'web', features: { speechSynthesis: true } },
  });
  assert.equal(ok.allowed, true);
  assert.match(ok.message, /Nothing has been delivered yet/);
});

test('speech chunking and notification plans never claim delivery', () => {
  const chunks = chunkSpeechText('Sales are up today. Two approvals are waiting! Call the supplier before noon?');
  assert.equal(chunks.length, 1);
  assert.ok(chunkSpeechText('word '.repeat(200)).every((c) => c.length <= 220));
  assert.deepEqual(chunkSpeechText(''), []);
  const plan = createNotificationPlan({ id: 'n1', kind: 'alarm', title: 'Approve quote', environment: { platform: 'web' } });
  assert.equal(plan.status, 'blocked');
  assert.equal(plan.scheduled, false);
  assert.equal(plan.delivered, false);
  const ready = createNotificationPlan({ id: 'n2', kind: 'approval', title: 'Approve quote', environment: androidReady });
  assert.equal(ready.status, 'ready_to_schedule');
  assert.equal(ready.scheduled, false);
});

const eventInput = {
  id: 'e1', businessId: 'b1', title: 'Supplier call, Q1; review',
  startsAt: '2026-12-25T10:00:00Z', endsAt: '2026-12-25T11:00:00Z',
  timezone: 'Africa/Nairobi', remindersMinutesBefore: [1440, 60],
  attendees: [{ name: 'Achieng', email: 'achieng@example.com' }],
  createdAt: '2026-12-24T00:00:00Z',
};

test('calendar event model validates and never claims sync/invite', () => {
  const event = createCalendarEvent(eventInput);
  assert.equal(event.syncState, 'internal_only');
  assert.equal(event.inviteState, 'not_sent');
  assert.equal(event.attendees[0].inviteStatus, 'not_sent');
  assert.deepEqual(event.remindersMinutesBefore, [1440, 60]);
  assert.throws(() => createCalendarEvent({ ...eventInput, endsAt: eventInput.startsAt }), /endsAt must be after/);
  assert.throws(() => createCalendarEvent({ ...eventInput, timezone: 'Nairobi' }), /IANA/);
  assert.throws(() => createCalendarEvent({ ...eventInput, remindersMinutesBefore: [60, 60] }), /unique/);
  assert.throws(() => createCalendarEvent({ ...eventInput, remindersMinutesBefore: [999999] }), /reminder offset/);
  assert.throws(() => createCalendarEvent({ ...eventInput, attendees: [{ email: 'nope' }] }), /valid email/);
  assert.equal(validateCalendarEvent(null).ok, false);
  const moved = rescheduleCalendarEvent(event, { startsAt: '2026-12-26T10:00:00Z', endsAt: '2026-12-26T11:00:00Z' });
  assert.equal(moved.startsAt, '2026-12-26T10:00:00.000Z');
  assert.equal(cancelCalendarEvent(event, '2026-12-24T12:00:00Z').status, 'cancelled');
});

test('reminders, due list, conflicts, slots and ics are model-only', () => {
  const event = createCalendarEvent(eventInput);
  const schedule = reminderSchedule(event);
  assert.deepEqual(schedule.map((r) => r.fireAt), ['2026-12-24T10:00:00.000Z', '2026-12-25T09:00:00.000Z']);
  assert.ok(schedule.every((r) => r.osScheduled === false && r.delivered === false));
  assert.deepEqual(reminderSchedule(cancelCalendarEvent(event)), []);
  const due = dueReminders([event], '2026-12-25T09:30:00Z', 60);
  assert.equal(due.length, 1);
  assert.equal(due[0].title, event.title);

  const reminder = createReminder({ id: 'r1', businessId: 'b1', title: 'Pay supplier', fireAt: '2026-12-25T08:00:00Z', timezone: 'Africa/Nairobi' });
  assert.equal(reminder.osScheduled, false);
  assert.throws(() => createReminder({ id: 'r2', businessId: 'b1', title: 'x', fireAt: '2026-12-25T08:00:00Z', repeat: 'hourly' }), TypeError);

  const other = createCalendarEvent({ ...eventInput, id: 'e2', startsAt: '2026-12-25T10:30:00Z', endsAt: '2026-12-25T11:30:00Z' });
  assert.deepEqual(findCalendarConflicts([event, other]), [{ aId: 'e1', bId: 'e2' }]);

  const slots = proposeMeetingSlots({
    windowStart: '2026-12-25T09:00:00Z', windowEnd: '2026-12-25T13:00:00Z',
    durationMinutes: 60, existingEvents: [event],
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-12-25T09:00:00.000Z', '2026-12-25T11:00:00.000Z', '2026-12-25T12:00:00.000Z']);
  assert.ok(slots.every((s) => s.booked === false));

  const ics = toICalendar(event);
  assert.match(ics, /BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261225T100000Z/);
  assert.match(ics, /SUMMARY:Supplier call\\, Q1\\; review/);
  assert.match(ics, /TRIGGER:-PT1440M/);
});

test('file metadata validation blocks paths, executables, mismatches, secret refs', () => {
  const good = { id: 'f1', businessId: 'b1', name: 'contract.pdf', mimeType: 'application/pdf', sizeBytes: 12345, category: 'contract' };
  assert.equal(validateFileMetadata(good).ok, true);
  assert.equal(sanitizeFileName('../../etc/passwd.pdf'), 'passwd.pdf');
  for (const bad of [
    { ...good, name: '../contract.pdf' },
    { ...good, name: 'run.exe' },
    { ...good, name: 'page.html' },
    { ...good, mimeType: 'image/png' },
    { ...good, sizeBytes: 0 },
    { ...good, sizeBytes: 26 * 1024 * 1024 },
    { ...good, category: 'secret' },
    { ...good, sha256: 'xyz' },
    { ...good, visibility: 'customer' }, // no customerId
    { ...good, storageRef: 'https://bucket.example/x?token=abc' },
    { ...good, storageRef: 'b1/../other/contract.pdf' },
  ]) assert.equal(validateFileMetadata(bad).ok, false, JSON.stringify(bad));
});

test('file record is not stored until evidence; access is scoped', () => {
  let record = createFileRecord({
    id: 'f2', businessId: 'b1', name: 'invoice.pdf', mimeType: 'application/pdf',
    sizeBytes: 999, category: 'invoice', visibility: 'customer', customerId: 'c1',
    createdAt: '2026-12-24T00:00:00Z',
  });
  assert.equal(record.uploadState, 'not_uploaded');
  assert.equal(record.contentStored, false);
  assert.equal(fileAccessDecision(record, { role: 'customer', businessId: 'b1', customerId: 'c1' }).allowed, false);
  assert.throws(() => markFileStored(record, { storageRef: 'b1/f2/invoice.pdf' }), TypeError);
  record = markFileStored(record, { storageRef: 'b1/f2/invoice.pdf', sha256: 'a'.repeat(64), storedAt: '2026-12-24T01:00:00Z' });
  assert.equal(record.contentStored, true);
  assert.equal(fileAccessDecision(record, { role: 'owner', businessId: 'b1' }).allowed, true);
  assert.equal(fileAccessDecision(record, { role: 'owner', businessId: 'b2' }).allowed, false);
  assert.equal(fileAccessDecision(record, { role: 'customer', businessId: 'b1', customerId: 'c1' }).allowed, true);
  assert.equal(fileAccessDecision(record, { role: 'customer', businessId: 'b1', customerId: 'c2' }).allowed, false);
  const priv = createFileRecord({ id: 'f3', businessId: 'b1', name: 'receipt.png', mimeType: 'image/png', sizeBytes: 10, category: 'receipt' });
  assert.equal(fileAccessDecision(priv, { role: 'member', businessId: 'b1' }).allowed, false);
});

test('portal access stores hashed token only and enforces expiry/scope', () => {
  const access = createPortalAccess({
    id: 'pa1', businessId: 'b1', customerId: 'c1', views: ['invoice', 'progress'],
    token: TOKEN, createdAt: '2026-12-24T00:00:00Z', ttlHours: 48,
  });
  assert.equal(access.tokenHash, hashPortalToken(TOKEN));
  assert.equal(JSON.stringify(access).includes(TOKEN), false);
  assert.equal(access.hosted, false);
  assert.equal(access.linkShared, false);
  assert.equal(portalAccessStatus(access, '2026-12-25T00:00:00Z'), 'active');
  assert.equal(portalAccessStatus(access, '2026-12-26T00:00:00Z'), 'expired'); // exclusive
  assert.equal(verifyPortalAccess(access, { token: TOKEN, at: '2026-12-25T00:00:00Z', view: 'invoice' }).allowed, true);
  assert.equal(verifyPortalAccess(access, { token: TOKEN + 'x', at: '2026-12-25T00:00:00Z' }).allowed, false);
  assert.equal(verifyPortalAccess(access, { token: TOKEN, at: '2026-12-25T00:00:00Z', view: 'demo' }).allowed, false);
  assert.equal(verifyPortalAccess(access, { token: TOKEN, at: '2026-12-25T00:00:00Z', customerId: 'c2' }).allowed, false);
  assert.throws(() => createPortalAccess({ id: 'x', businessId: 'b1', customerId: 'c1', views: ['demo'], token: 'short' }), /at least 32/);
  assert.throws(() => createPortalAccess({ id: 'x', businessId: 'b1', customerId: 'c1', views: ['admin'], token: TOKEN }), /views/);
  assert.throws(() => createPortalAccess({ id: 'x', businessId: 'b1', customerId: 'c1', views: ['demo'], token: TOKEN, ttlHours: 24 * 31 }), /ttlHours/);
  // Backend path: precomputed hash only.
  const fromHash = createPortalAccess({ id: 'pa2', businessId: 'b1', customerId: 'c1', views: ['demo'], tokenHash: hashPortalToken(TOKEN), createdAt: '2026-12-24T00:00:00Z' });
  assert.equal(verifyPortalAccess(fromHash, { token: TOKEN, at: '2026-12-24T01:00:00Z' }).allowed, true);
});

test('portal consume/revoke/rotate and maxUses', () => {
  let access = createPortalAccess({
    id: 'pa3', businessId: 'b1', customerId: 'c1', views: ['demo'],
    token: TOKEN, createdAt: '2026-12-24T00:00:00Z', maxUses: 1,
  });
  const first = consumePortalAccess(access, { token: TOKEN, at: '2026-12-24T01:00:00Z' });
  assert.equal(first.decision.allowed, true);
  access = first.record;
  assert.equal(access.useCount, 1);
  assert.equal(portalAccessStatus(access, '2026-12-24T02:00:00Z'), 'exhausted');
  assert.equal(consumePortalAccess(access, { token: TOKEN, at: '2026-12-24T02:00:00Z' }).decision.allowed, false);

  const rotated = rotatePortalAccess(access, { id: 'pa4', token: TOKEN + 'ZZ', at: '2026-12-24T03:00:00Z' });
  assert.equal(portalAccessStatus(rotated.revoked, '2026-12-24T03:00:00Z'), 'revoked');
  assert.equal(verifyPortalAccess(rotated.access, { token: TOKEN + 'ZZ', at: '2026-12-24T04:00:00Z' }).allowed, true);
  assert.equal(portalAccessStatus(revokePortalAccess(rotated.access, '2026-12-24T05:00:00Z'), '2026-12-24T05:00:00Z'), 'revoked');
});

test('portal view exposes only granted, own-customer, non-secret data', () => {
  const access = createPortalAccess({
    id: 'pa5', businessId: 'b1', customerId: 'c1', views: ['invoice'],
    token: TOKEN, createdAt: '2026-12-24T00:00:00Z',
  });
  const view = buildPortalView(access, {
    token: TOKEN,
    at: '2026-12-24T01:00:00Z',
    demo: { businessId: 'b1', customerId: 'c1', title: 'Hidden demo' },
    invoices: [
      { id: 'i1', businessId: 'b1', customerId: 'c1', total: 5000, apiKey: 'nope', nested: { session: 'nope', ok: 1 } },
      { id: 'i2', businessId: 'b1', customerId: 'c2', total: 9999 },
      { id: 'i3', total: 1 },
    ],
    progress: [{ id: 'p1', businessId: 'b1', customerId: 'c1', note: 'hidden, not granted' }],
  });
  assert.equal(view.allowed, true);
  assert.deepEqual(Object.keys(view.views), ['invoices']);
  assert.equal(view.views.invoices.length, 1);
  assert.equal(view.views.invoices[0].total, 5000);
  assert.equal('apiKey' in view.views.invoices[0], false);
  assert.deepEqual(view.views.invoices[0].nested, { ok: 1 });
  const expired = buildPortalView(access, { token: TOKEN, at: '2027-02-01T00:00:00Z', invoices: [] });
  assert.equal(buildPortalView(access, { at: '2026-12-24T01:00:00Z', invoices: [] }).allowed, false);
  assert.equal(expired.allowed, false);
});

test('portal sharing is gated on hosted HTTPS; creating a record is not', () => {
  assert.equal(gateCapabilityAction({ capabilityId: 'customer_portal', action: 'create_portal_access', environment: {} }).allowed, true);
  const share = gateCapabilityAction({ capabilityId: 'customer_portal', action: 'share_portal_link', environment: { platform: 'web' } });
  assert.equal(share.allowed, false);
  assert.match(share.ownerAction, /Deploy the portal \+ backend over HTTPS/);
  const httpOnly = gateCapabilityAction({
    capabilityId: 'customer_portal', action: 'share_portal_link',
    environment: { platform: 'web', backend: { portalHosted: true, portalOriginHttps: false } },
  });
  assert.match(httpOnly.ownerAction, /HTTPS only/);
});
