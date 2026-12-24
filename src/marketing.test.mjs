import test from 'node:test';
import assert from 'node:assert/strict';
import * as mkt from './marketing.mjs';

const connected = { channel: 'Instagram', status: 'connected', official: true, accountId: 'orvanta.ke' };
test('strategy/campaign records; paid campaign needs approval to activate', () => {
  const s = mkt.createStrategy({ title: 'Nakuru salons', channels: ['Instagram', 'Bogus'] });
  assert.deepEqual(s.channels, ['Instagram']);
  const paid = mkt.createCampaign({ id: 'c1', title: 'Ads', channel: 'Instagram', budgetKes: 5000 });
  assert.throws(() => mkt.transitionCampaign(paid, 'Active'), /Approved approval/);
  assert.equal(mkt.transitionCampaign(paid, 'Active', { approval: { status: 'Approved' } }).status, 'Active');
  const free = mkt.createCampaign({ title: 'Organic', budgetKes: 0 });
  assert.equal(mkt.transitionCampaign(free, 'Active').status, 'Active');
});
test('channel not connected unless official verified', () => {
  assert.equal(mkt.channelStatus('Instagram').status, 'not_connected');
  assert.equal(mkt.channelStatus('Instagram', { official: true, verifiedAt: '2026-12-24', accountId: 'x' }).status, 'connected');
  assert.equal(mkt.channelStatus('Instagram', { official: false, verifiedAt: '2026-12-24', accountId: 'x' }).status, 'not_connected');
});
test('publish gate: approval + connected channel + caption/media required', () => {
  let item = mkt.createContentItem({ id: 'i1', type: 'Video', channel: 'Instagram', title: 'Demo', caption: 'Bookings?', mediaFileIds: ['f1'] });
  assert.equal(mkt.publishGate(item).allowed, false);
  item = mkt.transitionContent(item, 'Approved');
  assert.throws(() => mkt.transitionContent(item, 'Scheduled', { approval: { status: 'Approved' } }), /not officially connected/);
  const scheduled = mkt.transitionContent(item, 'Scheduled', { approval: { status: 'Approved' }, channel: connected, scheduledAt: '2026-12-25T09:00:00Z' });
  assert.equal(scheduled.status, 'Scheduled');
  const published = mkt.transitionContent(scheduled, 'Published', { approval: { status: 'Approved' }, channel: connected, publishedUrl: 'https://example.invalid/p/1' });
  assert.ok(published.publishedAt);
  const bare = mkt.createContentItem({ type: 'Image', title: 'x' });
  assert.ok(mkt.publishGate(bare, { approval: { status: 'Approved' }, channel: connected }).reasons.length >= 1);
});
test('content calendar separates undated drafts', () => {
  const cal = mkt.contentCalendar([
    { id: 'a', status: 'Scheduled', scheduledAt: '2026-12-26' },
    { id: 'b', status: 'Scheduled', scheduledAt: '2026-12-25' },
    { id: 'c', status: 'Draft', scheduledAt: null },
  ]);
  assert.deepEqual(cal.scheduled.map((x) => x.id), ['b', 'a']); assert.equal(cal.undatedDrafts.length, 1);
});
test('performance: reach/leads/conversions, cost vs results, revenue null if unrecorded', () => {
  const campaign = mkt.createCampaign({ id: 'c1', title: 'Ads', budgetKes: 10000 });
  const records = [mkt.recordPerformance({ campaignId: 'c1', reach: 1000, leads: 50, conversions: 5, spendKes: 5000 })];
  const p = mkt.campaignPerformance(campaign, records);
  assert.equal(p.reachToLeadPct, 5); assert.equal(p.leadToConversionPct, 10);
  assert.equal(p.costPerLeadKes, 100); assert.equal(p.costPerConversionKes, 1000);
  assert.equal(p.revenueKes, null); assert.equal(p.roas, null);
  const withRevenue = mkt.campaignPerformance(campaign, [mkt.recordPerformance({ campaignId: 'c1', spendKes: 5000, revenueKes: 15000, leads: 10 })]);
  assert.equal(withRevenue.roas, 3);
  assert.equal(mkt.costVsResults([campaign], records)[0].costPerLeadKes, 100);
});
