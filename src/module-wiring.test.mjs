import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeModules, ASSISTANT_IDENTITY } from './module-wiring.mjs';

test('identity is Satoro with owner alert voice, no wake/call claim', () => {
  assert.equal(ASSISTANT_IDENTITY.name, 'Satoro');
  assert.equal(ASSISTANT_IDENTITY.alertVoice, 'avocado_v2:isabella');
  assert.equal(ASSISTANT_IDENTITY.alertPhrase, 'This is Satoro Gojo');
  assert.equal(ASSISTANT_IDENTITY.alertVoiceLabel, 'Girl voice — Satoro Gojo (owner chosen 2026-12-24)');
  assert.equal(ASSISTANT_IDENTITY.wakeWordClaimed, false);
  assert.equal(ASSISTANT_IDENTITY.phoneCallClaimed, false);
});

test('summarizes real module records and urgent next actions', () => {
  const s = summarizeModules(
    { crmLeads: [{ id: '1', status: 'hot' }, { id: '2', status: 'deposit_pending' }],
      invoices: [{ id: '3', status: 'sent', amount: 7500 }, { id: '4', amount: -5 }],
      workforceJobs: [{ id: '5', status: 'blocked' }] },
    { approvals: [{ id: 'a', status: 'Pending' }], tasks: [{ id: 't', done: false }] },
  );
  assert.equal(s.status, 'NOT_DONE');
  assert.equal(s.totals.hotLeads, 1);
  assert.equal(s.totals.depositPending, 1);
  assert.equal(s.totals.invoiceTotal, 7500);
  assert.equal(s.totals.blockedJobs, 1);
  assert.ok(s.nextActions.some((a) => a.kind === 'approval' && a.urgent));
  assert.equal(s.claims.externalActionsExecuted, false);
});

test('empty workspace invents nothing', () => {
  const s = summarizeModules({}, {});
  assert.equal(s.totals.invoiceTotal, 0);
  assert.ok(s.modules.every((m) => m.count === 0));
  assert.ok(s.nextActions.some((a) => a.kind === 'empty'));
});
