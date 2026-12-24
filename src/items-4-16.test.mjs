import test from 'node:test';
import assert from 'node:assert/strict';
import { items416Plan, providerAlignment, braveDecision, mergeReadiness, integrationGate, apkChain } from './items-4-16.mjs';

test('plan NOT DONE by default, next is item 4', () => {
  const p = items416Plan({});
  assert.equal(p.status, 'NOT DONE'); assert.equal(p.doneCount, 0); assert.equal(p.next.n, 4);
});
test('truthy non-boolean does not count as done', () => {
  assert.equal(items416Plan({ liveLoginTested: 'yes' }).doneCount, 0);
});
test('all true = DONE', () => {
  const all = Object.fromEntries(items416Plan({}).items.map(i => [i.key, true]));
  assert.equal(items416Plan(all).status, 'DONE');
});
test('provider mismatch openai+gemini flagged', () => {
  const r = providerAlignment({ aiProvider: 'openai', aiModel: 'gemini-3.8-flash' });
  assert.equal(r.aligned, false); assert.equal(r.issue, 'provider_model_mismatch');
});
test('provider aligned google+gemini', () => {
  assert.equal(providerAlignment({ aiProvider: 'google', aiModel: 'gemini-3.8-flash' }).aligned, true);
});
test('brave hypothesis-only without pricing approval', () => {
  assert.equal(braveDecision({ keyPresent: true }).mode, 'hypothesis_only');
  assert.equal(braveDecision({ keyPresent: true, pricingApproved: true }).mode, 'live_research_allowed');
});
test('deploy yes is not merge yes', () => {
  const r = mergeReadiness({ ciGreen: true, mergeable: true, ownerDeployYes: true });
  assert.equal(r.ready, false); assert.ok(r.blockedBy.includes('owner_merge_yes_missing'));
});
test('merge ready only ci+mergeable+merge yes', () => {
  assert.equal(mergeReadiness({ ciGreen: true, mergeable: true, ownerMergeYes: true }).ready, true);
});
test('integration needs verified official record', () => {
  assert.equal(integrationGate({ status: 'connected' }).connected, false);
  assert.equal(integrationGate({ status: 'connected', official: true, verifiedAt: '2026-12-24' }).connected, true);
});
test('apk chain order enforced', () => {
  assert.equal(apkChain({ apkDeviceTested: true }).tested, false);
  assert.equal(apkChain({ expoTokenReady: true, apkBuilt: true, apkDeviceTested: true }).tested, true);
});
