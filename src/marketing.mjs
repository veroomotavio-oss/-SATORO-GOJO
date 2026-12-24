// Slice 8 — Marketing / social. Pure logic only: no posting, no network.
// Checklist: marketing/social. Channels are NOT connected unless an official,
// owner-verified account record is supplied. Publishing is approval-gated:
// a draft can only become Scheduled/Published with an Approved approval AND
// a connected official channel. This module never publishes anything itself.

let counter = 0;
const makeId = (prefix, id) => id || `${prefix}-${Date.now()}-${++counter}`;
const nowIso = (at) => at || new Date().toISOString();
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function requireText(v, f) { const s = String(v ?? '').trim(); if (!s) throw new TypeError(`${f} is required`); return s; }
function requireNonNegative(v, f) { const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new RangeError(`${f} must be a non-negative number`); return round2(n); }

export const CHANNELS = ['Instagram', 'TikTok', 'Facebook', 'WhatsApp', 'Email', 'Website', 'Other'];
export const CONTENT_TYPES = ['Post', 'Image', 'Video', 'Ad', 'Story', 'Carousel'];
export const CONTENT_STATUSES = ['Draft', 'In Review', 'Approved', 'Scheduled', 'Published', 'Rejected', 'Archived'];
export const CAMPAIGN_STATUSES = ['Draft', 'Active', 'Paused', 'Completed', 'Cancelled'];

export function createStrategy(input = {}) {
  return {
    id: makeId('strategy', input.id), businessId: input.businessId || null,
    title: requireText(input.title, 'title'), audience: String(input.audience || ''),
    goal: String(input.goal || ''), channels: (input.channels || []).filter((c) => CHANNELS.includes(c)),
    budgetKes: requireNonNegative(input.budgetKes ?? 0, 'budgetKes'),
    status: 'Draft', createdAt: nowIso(input.createdAt),
  };
}
export function createCampaign(input = {}) {
  const status = input.status || 'Draft';
  if (!CAMPAIGN_STATUSES.includes(status)) throw new RangeError(`Unknown campaign status: ${status}`);
  return {
    id: makeId('campaign', input.id), businessId: input.businessId || null, strategyId: input.strategyId || null,
    title: requireText(input.title, 'title'), objective: String(input.objective || ''),
    channel: CHANNELS.includes(input.channel) ? input.channel : 'Other',
    budgetKes: requireNonNegative(input.budgetKes ?? 0, 'budgetKes'),
    spentKes: requireNonNegative(input.spentKes ?? 0, 'spentKes'),
    startsAt: input.startsAt || null, endsAt: input.endsAt || null,
    status, createdAt: nowIso(input.createdAt),
  };
}
export function transitionCampaign(campaign, status, { approval = null, at } = {}) {
  const allowed = { Draft: ['Active', 'Cancelled'], Active: ['Paused', 'Completed', 'Cancelled'], Paused: ['Active', 'Completed', 'Cancelled'], Completed: [], Cancelled: [] };
  if (!(allowed[campaign.status] || []).includes(status)) throw new RangeError(`Campaign cannot move ${campaign.status} -> ${status}`);
  // A paid campaign (budget > 0) cannot go Active without owner approval: no spend without approval.
  if (status === 'Active' && campaign.budgetKes > 0 && (!approval || approval.status !== 'Approved')) {
    throw new RangeError('Paid campaign cannot become Active without an Approved approval record');
  }
  return { ...campaign, status, updatedAt: nowIso(at) };
}

// Content draft records (post/image/video/ad). Draft = record only.
export function createContentItem(input = {}) {
  const type = input.type || 'Post';
  if (!CONTENT_TYPES.includes(type)) throw new RangeError(`Unknown content type: ${type}`);
  return {
    id: makeId('content', input.id), businessId: input.businessId || null, campaignId: input.campaignId || null,
    type, channel: CHANNELS.includes(input.channel) ? input.channel : 'Other',
    title: requireText(input.title, 'title'), caption: String(input.caption || ''),
    mediaFileIds: Array.isArray(input.mediaFileIds) ? [...input.mediaFileIds] : [],
    hashtags: Array.isArray(input.hashtags) ? [...input.hashtags] : [],
    scheduledAt: input.scheduledAt || null, publishedAt: null, publishedUrl: null,
    status: 'Draft', createdAt: nowIso(input.createdAt),
  };
}
// Official-only channel connection status (same rule as slice 6).
export function channelStatus(channel, config = null) {
  if (config && config.official === true && config.verifiedAt && config.accountId) {
    return { channel, status: 'connected', official: true, accountId: config.accountId, verifiedAt: config.verifiedAt };
  }
  return { channel, status: 'not_connected', official: false, note: `${channel} is not connected. Official owner account/API approval required before scheduling or publishing can happen.` };
}
// Schedule/publish approval gate. Returns reasons instead of pretending.
export function publishGate(item, { approval = null, channel = null } = {}) {
  const reasons = [];
  if (!approval || approval.status !== 'Approved') reasons.push('No Approved approval record — owner must approve this exact content first');
  const ch = channel || channelStatus(item.channel);
  if (ch.status !== 'connected' || ch.official !== true) reasons.push(`${item.channel} channel is not officially connected`);
  if (!item.caption && ['Post', 'Carousel', 'Video'].includes(item.type)) reasons.push('Caption is empty');
  if (['Image', 'Video', 'Carousel'].includes(item.type) && !(item.mediaFileIds || []).length) reasons.push('No media file attached');
  return { allowed: reasons.length === 0, reasons };
}
export function transitionContent(item, status, { approval = null, channel = null, scheduledAt, publishedUrl, at } = {}) {
  const allowed = { Draft: ['In Review', 'Approved', 'Rejected', 'Archived'], 'In Review': ['Approved', 'Rejected', 'Draft'], Approved: ['Scheduled', 'Published', 'Archived'], Scheduled: ['Published', 'Approved', 'Archived'], Published: ['Archived'], Rejected: ['Draft', 'Archived'], Archived: [] };
  if (!(allowed[item.status] || []).includes(status)) throw new RangeError(`Content cannot move ${item.status} -> ${status}`);
  if (['Scheduled', 'Published'].includes(status)) {
    const gate = publishGate(item, { approval, channel });
    if (!gate.allowed) throw new RangeError(`Cannot ${status === 'Scheduled' ? 'schedule' : 'publish'}: ${gate.reasons.join('; ')}`);
  }
  return {
    ...item, status,
    scheduledAt: scheduledAt || item.scheduledAt,
    publishedAt: status === 'Published' ? nowIso(at) : item.publishedAt,
    publishedUrl: status === 'Published' ? (publishedUrl || item.publishedUrl) : item.publishedUrl,
    updatedAt: nowIso(at),
  };
}
// Content calendar: recorded items in a date range, ordered. Undated drafts listed separately.
export function contentCalendar(items, { from, to, businessId } = {}) {
  const list = (items || []).filter((i) => businessId === undefined || i.businessId === businessId);
  const dated = list.filter((i) => i.scheduledAt || i.publishedAt)
    .map((i) => ({ ...i, calendarAt: i.publishedAt || i.scheduledAt }))
    .filter((i) => (!from || i.calendarAt >= from) && (!to || i.calendarAt <= to))
    .sort((a, b) => a.calendarAt.localeCompare(b.calendarAt));
  return { scheduled: dated, undatedDrafts: list.filter((i) => !i.scheduledAt && !i.publishedAt && i.status === 'Draft') };
}

// Performance records: only numbers the owner/platform actually reported.
export function recordPerformance(input = {}) {
  const num = (v, f) => { const n = Number(v ?? 0); if (!Number.isFinite(n) || n < 0) throw new RangeError(`${f} must be a non-negative number`); return n; };
  return {
    id: makeId('perf', input.id), campaignId: input.campaignId || null, contentId: input.contentId || null,
    businessId: input.businessId || null, channel: CHANNELS.includes(input.channel) ? input.channel : 'Other',
    reach: num(input.reach, 'reach'), impressions: num(input.impressions, 'impressions'),
    clicks: num(input.clicks, 'clicks'), leads: num(input.leads, 'leads'), conversions: num(input.conversions, 'conversions'),
    spendKes: round2(num(input.spendKes, 'spendKes')),
    revenueKes: input.revenueKes === undefined || input.revenueKes === null ? null : round2(num(input.revenueKes, 'revenueKes')),
    recordedAt: nowIso(input.recordedAt), source: String(input.source || 'manual'),
  };
}
export function campaignPerformance(campaign, records) {
  const list = (records || []).filter((r) => r.campaignId === campaign.id);
  const sum = (k) => list.reduce((s, r) => s + (r[k] || 0), 0);
  const reach = sum('reach'), leads = sum('leads'), conversions = sum('conversions'), spendKes = round2(sum('spendKes'));
  const revenueKnown = list.some((r) => r.revenueKes !== null && r.revenueKes !== undefined);
  const revenueKes = revenueKnown ? round2(list.reduce((s, r) => s + (r.revenueKes || 0), 0)) : null;
  const rate = (a, b) => (b ? round2((a / b) * 100) : null);
  return {
    campaignId: campaign.id, recordCount: list.length, reach, impressions: sum('impressions'), clicks: sum('clicks'),
    leads, conversions, spendKes, budgetKes: campaign.budgetKes,
    budgetUsedPct: campaign.budgetKes ? round2((spendKes / campaign.budgetKes) * 100) : null,
    reachToLeadPct: rate(leads, reach), leadToConversionPct: rate(conversions, leads),
    costPerLeadKes: leads ? round2(spendKes / leads) : null,
    costPerConversionKes: conversions ? round2(spendKes / conversions) : null,
    revenueKes, // null = not recorded, never invented
    roas: revenueKes !== null && spendKes ? round2(revenueKes / spendKes) : null,
    basedOnRecordedPerformanceOnly: true,
  };
}
export function costVsResults(campaigns, records) {
  return (campaigns || []).map((c) => {
    const p = campaignPerformance(c, records);
    return { campaignId: c.id, title: c.title, channel: c.channel, spendKes: p.spendKes, leads: p.leads, conversions: p.conversions, costPerLeadKes: p.costPerLeadKes, costPerConversionKes: p.costPerConversionKes, revenueKes: p.revenueKes, roas: p.roas };
  }).sort((a, b) => (a.costPerLeadKes ?? Infinity) - (b.costPerLeadKes ?? Infinity));
}
