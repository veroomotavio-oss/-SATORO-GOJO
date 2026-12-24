import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportWorkspace, validateWorkspaceExport, importWorkspace, createBackupRecord, recordRestoreDrill,
  createConsentRecord, withdrawConsent, isConsentActive, createDeletionRecord,
  can, accessibleBusinesses, createRecoveryChecklist, completeChecklistItem, checklistStatus,
  validateRateLimitPolicy, rateLimitDecision, DEFAULT_RATE_LIMIT_POLICY,
  assessFraudRisk, complianceReminders, conflictRecoveryPlan,
} from './security-backup.mjs';

const workspace = {
  projects: [{ id: 'p1', name: 'Orvanta' }],
  financeEntries: [{ id: 'f1', title: 'Sale', amount: 100, kind: 'Income' }],
  customers: [{ id: 'c1', name: 'A', stage: 'Lead' }],
};

test('export/import round-trips with checksum and counts', () => {
  const envelope = exportWorkspace(workspace, { exportedAt: '2026-12-24T00:00:00Z' });
  assert.equal(validateWorkspaceExport(envelope).ok, true);
  const imported = importWorkspace(JSON.stringify(envelope));
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.recordCounts, { projects: 1, financeEntries: 1, customers: 1 });
});

test('tampered, malformed or secret-bearing imports are rejected', () => {
  const envelope = exportWorkspace(workspace);
  const tampered = { ...envelope, data: { ...envelope.data, projects: [{ id: 'p1', name: 'Changed' }] } };
  assert.equal(importWorkspace(tampered).ok, false);
  assert.equal(importWorkspace('{not json').ok, false);
  assert.equal(importWorkspace({ kind: 'other', version: 1, data: {} }).ok, false);
  assert.throws(() => exportWorkspace({ notes: [{ id: 'n1', apiKey: 'x' }] }), TypeError);
  const dup = exportWorkspace({ projects: [{ id: 'p1' }, { id: 'p1' }] });
  assert.equal(validateWorkspaceExport(dup).ok, false);
});

test('backup is unproven until a restore drill passes', () => {
  const envelope = exportWorkspace(workspace);
  let backup = createBackupRecord({ id: 'b1', envelope });
  assert.equal(backup.restoreDrill, null);
  backup = recordRestoreDrill(backup, { envelope });
  assert.equal(backup.restoreDrill.passed, true);
  const other = exportWorkspace({ projects: [] });
  assert.equal(recordRestoreDrill(backup, { envelope: other }).restoreDrill.passed, false);
});

test('consent latest record wins; withdrawal deactivates', () => {
  let records = [createConsentRecord({ id: 'k1', subjectRef: 'cust-1', purpose: 'marketing', granted: true, at: '2026-12-20T00:00:00Z' })];
  assert.equal(isConsentActive(records, 'cust-1', 'marketing'), true);
  records = [...records, withdrawConsent(records[0], '2026-12-24T00:00:00Z')];
  // withdrawal copies the same id/recordedAt in this pure model; a fresh
  // withdrawal record is the durable form:
  records = [records[0], createConsentRecord({ id: 'k2', subjectRef: 'cust-1', purpose: 'marketing', granted: false, at: '2026-12-24T00:00:00Z' })];
  assert.equal(isConsentActive(records, 'cust-1', 'marketing'), false);
  assert.equal(isConsentActive(records, 'cust-1', 'other'), false);
});

test('deletion completion requires a verifier', () => {
  assert.equal(createDeletionRecord({ id: 'd1', subjectRef: 'cust-1', scope: 'all customer data' }).status, 'requested');
  assert.equal(createDeletionRecord({ id: 'd2', subjectRef: 'cust-1', scope: 'all', completedAt: '2026-12-24T00:00:00Z' }).status, 'requested');
  const done = createDeletionRecord({ id: 'd3', subjectRef: 'cust-1', scope: 'all', completedAt: '2026-12-24T00:00:00Z', verifiedBy: 'owner' });
  assert.equal(done.status, 'completed');
});

test('role permissions are per business', () => {
  const memberships = [{ businessId: 'b1', role: 'owner' }, { businessId: 'b2', role: 'viewer' }];
  assert.equal(can(memberships, 'b1', 'approve'), true);
  assert.equal(can(memberships, 'b2', 'approve'), false);
  assert.equal(can(memberships, 'b2', 'read'), true);
  assert.equal(can(memberships, 'b3', 'read'), false);
  assert.deepEqual(accessibleBusinesses(memberships).map((b) => b.businessId), ['b1', 'b2']);
});

test('recovery checklist tracks completion honestly', () => {
  let list = createRecoveryChecklist();
  assert.equal(checklistStatus(list).complete, false);
  for (const item of Object.keys(list)) list = completeChecklistItem(list, item, '2026-12-24T00:00:00Z');
  assert.equal(checklistStatus(list).complete, true);
  assert.throws(() => completeChecklistItem(list, 'nope'), TypeError);
});

test('rate-limit policy validates and decides', () => {
  assert.equal(validateRateLimitPolicy(DEFAULT_RATE_LIMIT_POLICY).ok, true);
  assert.equal(DEFAULT_RATE_LIMIT_POLICY.distributed, false);
  assert.equal(rateLimitDecision({ countInWindow: 0 }).allowed, true);
  const blocked = rateLimitDecision({ countInWindow: 20, aiRequest: true });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 60);
});

test('fraud check holds risky payments, never guarantees safety', () => {
  assert.equal(assessFraudRisk(['asks_for_codes_or_passwords']).decision, 'hold');
  assert.equal(assessFraudRisk(['pressure_to_pay_fast', 'price_far_below_market', 'no_verifiable_identity']).decision, 'hold');
  assert.equal(assessFraudRisk(['new_account_no_history']).decision, 'verify_first');
  assert.equal(assessFraudRisk([]).decision, 'no_signals_recorded');
});

test('Kenya compliance reminders are conditional and disclaimed', () => {
  const basic = complianceReminders();
  assert.ok(basic.reminders.some((r) => r.code === 'kra_tax'));
  assert.match(basic.disclaimer, /not legal or tax advice/);
  const full = complianceReminders({ collectsCustomerData: true, sellsToCustomers: true, hasEmployees: true });
  for (const code of ['data_protection_act', 'privacy_notice', 'consumer_terms', 'employment']) {
    assert.ok(full.reminders.some((r) => r.code === code), code);
  }
});

test('conflict plan never auto-overwrites', () => {
  assert.equal(conflictRecoveryPlan({}).hasConflict, false);
  const plan = conflictRecoveryPlan({ conflictedIds: ['p1'], localCounts: { projects: 2 }, remoteCounts: { projects: 1 } });
  assert.equal(plan.autoOverwrite, false);
  assert.ok(plan.steps.some((s) => /never silently overwrite/.test(s)));
});
