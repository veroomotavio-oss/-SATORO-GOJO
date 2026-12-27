import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAFT_JOB_TYPES, validateJobRequest, briefingDraft, followupDraft, contentDraft, researchDraft,
} from './job-drafts.mjs';

const AT = '2026-12-27T08:00:00.000Z';

test('validateJobRequest allows internal draft types, rejects external/unknown', () => {
  for (const type of DRAFT_JOB_TYPES) {
    assert.equal(validateJobRequest({ type, payload: {} }).ok, true, type);
  }
  assert.equal(validateJobRequest({ type: 'whatsapp_send', payload: {} }).ok, false);
  assert.equal(validateJobRequest({ type: 'external', payload: {} }).ok, false);
  assert.equal(validateJobRequest({}).ok, false);
  assert.equal(validateJobRequest({ type: 'briefing_draft', idempotencyKey: 'bad key!' }).ok, false);
  assert.equal(validateJobRequest({ type: 'briefing_draft', runAt: 'not-a-date' }).ok, false);
  const ok = validateJobRequest({ type: 'briefing_draft', businessId: 'biz1', idempotencyKey: 'abc-123', runAt: AT });
  assert.equal(ok.ok, true);
  assert.equal(ok.businessId, 'biz1');
  assert.equal(ok.runAt, AT);
});

test('briefing_draft builds a real briefing from recorded data, sends nothing', async () => {
  const result = await briefingDraft({
    business_id: 'biz1',
    payload: {
      workspace: {
        financeEntries: [{ id: 'f1', amount: 10000, kind: 'Income', category: 'Sales', businessId: 'biz1', createdAt: AT }],
        moduleRecords: { businesses: [{ id: 'biz1', name: 'Biz One' }] },
      },
    },
  }, AT);
  assert.equal(result.ok, true);
  assert.equal(result.sent, false);
  assert.equal(result.briefing.businessId, 'biz1');
  assert.equal(result.briefing.finance.summary.income, 10000);
});

test('followup_draft drafts due follow-ups as Satoro, never sends, skips won/lost', async () => {
  const result = await followupDraft({
    payload: {
      leads: [
        { id: 'l1', name: 'Glow Salon', stage: 'Contacted', source: 'Instagram DM', nextFollowUpAt: '2026-12-26T08:00:00.000Z' },
        { id: 'l2', name: 'Won Co', stage: 'Won', nextFollowUpAt: '2026-12-26T08:00:00.000Z' },
        { id: 'l3', name: 'Future Co', stage: 'New Lead', nextFollowUpAt: '2027-01-05T08:00:00.000Z' },
      ],
    },
  }, AT);
  assert.equal(result.sent, false);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.drafts.length, 1);
  assert.equal(result.drafts[0].businessName, 'Glow Salon');
  assert.equal(result.drafts[0].overdue, true);
  assert.match(result.drafts[0].text, /Satoro again/);
  assert.doesNotMatch(result.drafts[0].text, /Orvanta/);
});

test('content_draft creates a Draft and the publish gate blocks it', async () => {
  const result = await contentDraft({
    payload: { title: 'Demo offer', caption: 'Free demo, DM us', channel: 'Instagram', contentType: 'Post' },
  }, AT);
  assert.equal(result.published, false);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.content.status, 'Draft');
  assert.equal(result.publishGate.allowed, false);
  assert.ok(result.publishGate.reasons.length >= 2);
  await assert.rejects(() => contentDraft({ payload: {} }, AT), /requires payload\.title/);
});

test('research_draft labels evidence mode and requires a query', async () => {
  const fake = async (q) => ({ mode: 'free_fallback', status: 'no_sources', evidence: 'hypothesis_only', query: q, sources: [] });
  const result = await researchDraft({ payload: { query: 'Kenya salon bookings demand' } }, AT, fake);
  assert.equal(result.research.evidence, 'hypothesis_only');
  assert.equal(result.sent, false);
  await assert.rejects(() => researchDraft({ payload: {} }, AT, fake), /requires payload\.query/);
});
