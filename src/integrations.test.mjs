import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INTEGRATION_REGISTRY, getIntegration, listIntegrations, findSecretKeys,
  validateConnectionMetadata, connectionStatus, CAPABILITY_SPECS, capabilityStatus,
} from './integrations.mjs';

test('registry covers the checklist integrations, official-only, none pre-connected', () => {
  const ids = INTEGRATION_REGISTRY.map((i) => i.id);
  for (const id of ['whatsapp', 'instagram', 'facebook', 'email', 'ecommerce', 'payments', 'banking', 'accounting', 'shipping', 'crm']) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(INTEGRATION_REGISTRY.every((i) => i.officialOnly && i.status === 'not_connected' && !i.secretsStoredHere));
  assert.equal(getIntegration('nope'), null);
  assert.match(getIntegration('payments').officialRoute, /M-Pesa/);
});

test('connection is never pretended: verification evidence required', () => {
  assert.equal(connectionStatus(null).state, 'not_connected');
  assert.equal(connectionStatus({ providerId: 'whatsapp', authMethod: 'oauth', status: 'connected' }).state, 'not_connected');
  assert.equal(connectionStatus({ providerId: 'payments', authMethod: 'manual_records' }).state, 'manual_only');
  const ok = connectionStatus({
    providerId: 'instagram', authMethod: 'oauth', status: 'connected',
    accountLabel: '@orvanta.ke', verifiedAt: '2026-12-24T00:00:00Z',
  });
  assert.equal(ok.state, 'connected');
  assert.equal(ok.verified, true);
});

test('secret-like fields are rejected anywhere in metadata', () => {
  assert.deepEqual(findSecretKeys({ nested: { apiKey: 'x' }, label: 'ok' }), ['nested.apiKey']);
  const bad = validateConnectionMetadata({ providerId: 'email', authMethod: 'oauth', accessToken: 'abc' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes('accessToken')));
  assert.equal(validateConnectionMetadata({ providerId: 'email', authMethod: 'oauth', accountLabel: 'owner mailbox' }).ok, true);
  assert.equal(validateConnectionMetadata({ providerId: 'unknown', authMethod: 'oauth' }).ok, false);
});

test('listIntegrations merges truthful status per provider', () => {
  const list = listIntegrations([{ providerId: 'crm', authMethod: 'manual_records' }]);
  assert.equal(list.find((i) => i.id === 'crm').connection.state, 'manual_only');
  assert.equal(list.find((i) => i.id === 'whatsapp').connection.state, 'not_connected');
});

test('capability specs cover approved additions and stay unavailable without test evidence', () => {
  const ids = CAPABILITY_SPECS.map((c) => c.id);
  for (const id of ['voice_wake', 'voice_tap_to_talk', 'spoken_briefing', 'phone_call', 'push_approvals', 'alarm_approvals', 'calendar', 'email_triage', 'file_storage', 'customer_portal']) {
    assert.ok(ids.includes(id), id);
    assert.equal(capabilityStatus(id).state, id === 'phone_call' ? 'planned_later' : 'not_implemented');
  }
  const tested = capabilityStatus('voice_tap_to_talk', { testedAt: '2026-12-24T00:00:00Z', testedOn: 'TECNO SPARK 10', passed: true });
  assert.equal(tested.state, 'available');
  assert.equal(capabilityStatus('voice_tap_to_talk', { testedAt: '2026-12-24T00:00:00Z', passed: true }).state, 'not_implemented');
});
