import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseReadiness } from './release-readiness.mjs';

const ALL = { ciGreen:true, supabaseCloudConfigured:true, liveLoginTested:true, liveAiTested:true,
  twoDeviceSyncTested:true, workerDeployed:true, integrationsConnected:true,
  apkDeviceTested:true, ownerMergeYes:true, approvalSigningSecretSet:true };
const VERIFIED = { integrationConnections:[{ id:'wa', status:'connected', official:true, verifiedAt:'2026-12-24' }] };

test('default state is NOT_DONE with owner actions, no fake claims', () => {
  const r = releaseReadiness();
  assert.equal(r.status, 'NOT_DONE');
  assert.equal(r.canMerge, false);
  assert.ok(r.missingGates.includes('supabaseCloudConfigured'));
  assert.ok(r.ownerActions.length >= 4);
  assert.equal(r.claims.integrationsConnected, false);
  assert.equal(r.claims.revenueVerified, false);
  assert.equal(r.assistant.alertPhrase, 'This is Satoro Gojo');
});

test('integrations gate refuses check without verified official record', () => {
  const r = releaseReadiness({ checks: ALL, moduleRecords: { integrationConnections:[{ status:'connected', official:false, verifiedAt:'2026-12-24' }] } });
  assert.equal(r.status, 'NOT_DONE');
  assert.ok(r.missingGates.includes('integrationsConnected'));
  assert.equal(r.verifiedConnectionCount, 0);
});

test('DONE only when every gate true and verified connection exists', () => {
  const r = releaseReadiness({ checks: ALL, moduleRecords: VERIFIED,
    workspace: { approvals:[{status:'Pending'}], tasks:[{done:false}] } });
  assert.equal(r.status, 'DONE');
  assert.equal(r.canMerge, true);
  assert.deepEqual(r.missingGates, []);
  assert.equal(r.totals.pendingApprovals, 1);
  assert.equal(r.claims.externalActionsExecuted, false);
});

test('truthy non-boolean checks do not pass gates', () => {
  const r = releaseReadiness({ checks: { ...ALL, ciGreen:'yes' }, moduleRecords: VERIFIED });
  assert.equal(r.status, 'NOT_DONE');
  assert.ok(r.missingGates.includes('ciGreen'));
});
