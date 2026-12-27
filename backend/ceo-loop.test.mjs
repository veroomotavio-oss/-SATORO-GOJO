import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCeoCycle, dailyBriefing, nextDailyRunAt, slugifyKey, CEO_JOB_TYPES } from './ceo-loop.mjs';
import { validateJobRequest } from './job-drafts.mjs';

const AT = '2026-12-27T05:30:00.000Z';

test('ceo job types are queueable, external kinds still rejected', () => {
  for (const type of CEO_JOB_TYPES) {
    assert.equal(validateJobRequest({ type, payload: {} }).ok, true, type);
  }
  assert.equal(validateJobRequest({ type: 'whatsapp_send', payload: {} }).ok, false);
});

test('approved opportunity queues draft jobs, nothing sent/published/spent', () => {
  const out = planCeoCycle({
    opportunities: [
      { id: 'glow-bookings', name: 'Glow Bookings', ownerApproved: true, startupCostKes: 0, estimatedMonthlyProfitKes: 20000 },
      { name: 'Maybe Later', ownerApproved: false },
    ],
    workspace: {},
  }, AT);
  assert.equal(out.approvedCount, 1);
  assert.deepEqual(out.awaitingApproval, ['Maybe Later']);
  assert.equal(out.approvalRequired, true);
  assert.equal(out.sent, false);
  assert.equal(out.published, false);
  assert.equal(out.spentKes, 0);
  assert.equal(out.launches[0].launched, false);
  assert.ok(out.launches[0].tasks.length > 0);
  assert.deepEqual(out.enqueueJobs.map((j) => j.type), ['research_draft', 'content_draft', 'launch_draft', 'briefing_draft']);
  assert.deepEqual(out.enqueueJobs.map((j) => j.idempotencyKey), [
    'ceo-glow-bookings-research',
    'ceo-glow-bookings-content',
    'ceo-glow-bookings-launch',
    'ceo-glow-bookings-briefing-2026-12-27',
  ]);
});

test('unapproved opportunities create no child jobs', () => {
  const out = planCeoCycle({ opportunities: [{ name: 'Idea Only' }] }, AT);
  assert.equal(out.approvedCount, 0);
  assert.deepEqual(out.enqueueJobs, []);
  assert.equal(out.approvalRequired, true);
});

test('approved launches are capped', () => {
  const opportunities = Array.from({ length: 6 }, (_, i) => ({
    id: `opp-${i}`, name: `Opp ${i}`, ownerApproved: true,
  }));
  const out = planCeoCycle({ opportunities }, AT);
  assert.equal(out.approvedCount, 3);
  assert.equal(out.enqueueJobs.length, 12);
});

test('slugifyKey is idempotency-safe', () => {
  assert.equal(slugifyKey('Glow Bookings!! KE'), 'glow-bookings-ke');
  assert.equal(slugifyKey(''), 'opportunity');
  assert.match(slugifyKey('A/B_C'), /^[a-z0-9-]+$/);
});

test('nextDailyRunAt resolves 06:00 Asia/Qatar strictly after now', () => {
  // 2026-12-27T05:30Z = 08:30 Qatar, so next 06:00 Qatar is 2026-12-28T03:00Z.
  assert.equal(nextDailyRunAt(AT, { hour: 6, timeZone: 'Asia/Qatar' }), '2026-12-28T03:00:00.000Z');
  // 2026-12-27T01:00Z = 04:00 Qatar, same-day 06:00 Qatar = 03:00Z.
  assert.equal(
    nextDailyRunAt('2026-12-27T01:00:00.000Z', { hour: 6, timeZone: 'Asia/Qatar' }),
    '2026-12-27T03:00:00.000Z',
  );
  // Bad timezone falls back instead of throwing.
  assert.equal(nextDailyRunAt(AT, { hour: 6, timeZone: 'Not/AZone' }), '2026-12-28T03:00:00.000Z');
});

test('daily briefing stores result, sets no alarm, queues tomorrow once', async () => {
  const out = await dailyBriefing(
    { type: 'daily_briefing', payload: { timezone: 'Asia/Qatar', briefingHour: 6, workspace: {} } },
    AT,
  );
  assert.equal(out.sent, false);
  assert.equal(out.alarmSet, false);
  assert.ok(out.briefing);
  assert.equal(out.nextRunAt, '2026-12-28T03:00:00.000Z');
  assert.equal(out.enqueueJobs.length, 1);
  assert.equal(out.enqueueJobs[0].type, 'daily_briefing');
  assert.equal(out.enqueueJobs[0].runAt, out.nextRunAt);
  assert.equal(out.enqueueJobs[0].idempotencyKey, 'daily-briefing-2026-12-28-asia-qatar');
});
