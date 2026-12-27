// Batch C — CEO loop + daily briefing schedule.
//
// Closes the Batch B remainder: approved opportunities now create real
// internal draft jobs (research / content / briefing) through the worker
// queue, and the daily briefing reschedules itself one day at a time.
// Drafts and internal jobs only: nothing here sends, publishes, spends,
// contacts anyone or alarms the owner. Unapproved opportunities are
// prepared only and wait for the owner's basic yes. Meta/WhatsApp remain
// skipped by the owner; Brave remains later (free fallback research is
// labelled as such by the research_draft job it queues).

import { prepareBusiness, launchBusiness, selectStrongest } from '../src/autonomous17.mjs';
import { buildBriefing } from '../src/briefing.mjs';

export const CEO_JOB_TYPES = Object.freeze(['ceo_cycle', 'daily_briefing']);

const MAX_OPPORTUNITIES = 20;
const MAX_APPROVED_LAUNCHES = 3;
const MAX_CHILD_JOBS = 20;
const MAX_WORKSPACE_BYTES = 150_000;

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const rows = (v, max) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object').slice(0, max) : []);

export function slugifyKey(value) {
  const slug = String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'opportunity';
}

function validTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'Asia/Qatar';
  }
}

/** Next daily briefing instant strictly after `atIso`, at hour:minute in
 *  the given IANA timezone. Pure schedule logic; the worker chain below
 *  is what actually queues it. */
export function nextDailyRunAt(atIso, { hour = 6, minute = 0, timeZone = 'Asia/Qatar' } = {}) {
  const tz = validTimeZone(text(timeZone, 60) || 'Asia/Qatar');
  const h = Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 6;
  const m = Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : 0;
  const start = Date.parse(atIso);
  if (!Number.isFinite(start)) throw new Error('nextDailyRunAt requires a valid date/time');
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
  });
  // Step minute by minute (max 48h) until local time matches. Simple,
  // DST-safe, and cheap at one call per daily job.
  let candidate = Math.floor(start / 60_000) * 60_000 + 60_000;
  for (let i = 0; i < 48 * 60; i += 1) {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(candidate)).map((p) => [p.type, p.value]));
    if (Number(parts.hour) === h && Number(parts.minute) === m) {
      return new Date(candidate).toISOString();
    }
    candidate += 60_000;
  }
  throw new Error('nextDailyRunAt could not resolve a daily slot');
}

function childJobsFor(opportunity, payload, at) {
  const name = text(opportunity.businessName || opportunity.name, 120) || 'New Business';
  const slug = slugifyKey(opportunity.id || name);
  const businessId = text(payload.businessId || opportunity.businessId, 80) || null;
  const market = text(payload.market, 40) || 'Kenya';
  const date = String(at).slice(0, 10);
  const workspace = payload.workspace && typeof payload.workspace === 'object' && !Array.isArray(payload.workspace)
    ? payload.workspace : {};
  return [
    {
      type: 'research_draft',
      businessId,
      idempotencyKey: `ceo-${slug}-research`,
      payload: { query: `${name} market demand ${market} zero capital`, opportunity: name },
    },
    {
      type: 'content_draft',
      businessId,
      idempotencyKey: `ceo-${slug}-content`,
      payload: {
        title: `${name} launch post draft`,
        caption: `${name} is being prepared. Want a free demo first? Reply DEMO.`,
        channel: 'Instagram',
        businessId,
      },
    },
    {
      type: 'launch_draft',
      businessId,
      idempotencyKey: `ceo-${slug}-launch`,
      payload: {
        ownerApproved: true,
        businessName: name,
        businessId,
        opportunity: {
          id: text(opportunity.id, 80) || slug,
          title: text(opportunity.title, 160) || name,
          audience: text(opportunity.audience, 300),
          problem: text(opportunity.problem, 500),
          idea: text(opportunity.idea || opportunity.offer, 500),
          status: 'Approved',
        },
        catalogue: Array.isArray(opportunity.catalogue) ? opportunity.catalogue.slice(0, 12) : [],
        financeEntries: Array.isArray(payload.financeEntries) ? payload.financeEntries.slice(0, 500) : [],
      },
    },
    {
      type: 'briefing_draft',
      businessId,
      idempotencyKey: `ceo-${slug}-briefing-${date}`,
      payload: { workspace, businessId },
    },
  ];
}

/** One CEO cycle over recorded opportunities. Owner-approved ones get
 *  launch tasks plus queued internal draft jobs (idempotency-keyed, so a
 *  re-run never duplicates launch prep). Everything else is prepared
 *  only and reported as awaiting the owner's basic yes. */
export function planCeoCycle(payload = {}, at) {
  const opportunities = rows(payload.opportunities, MAX_OPPORTUNITIES);
  const approved = opportunities.filter((o) => o.ownerApproved === true).slice(0, MAX_APPROVED_LAUNCHES);
  const awaiting = opportunities.filter((o) => o.ownerApproved !== true);
  const pick = selectStrongest(opportunities, {});
  const launches = [];
  const enqueueJobs = [];
  for (const opportunity of approved) {
    const name = text(opportunity.businessName || opportunity.name, 120) || 'New Business';
    const prepared = prepareBusiness(opportunity, {});
    const launch = launchBusiness(opportunity, { ownerApproved: true });
    launches.push({
      name,
      status: launch.status,
      launched: false,
      tasks: launch.project?.tasks || [],
      gates: launch.gates || [],
      preparedStatus: prepared.status,
      spentKes: 0,
    });
    enqueueJobs.push(...childJobsFor(opportunity, payload, at));
  }
  return {
    ok: true,
    type: 'ceo_cycle',
    at,
    approvalRequired: awaiting.length > 0,
    sent: false,
    published: false,
    spentKes: 0,
    evaluated: opportunities.length,
    approvedCount: approved.length,
    awaitingApproval: awaiting.map((o) => text(o.businessName || o.name, 120) || 'Unnamed opportunity'),
    strongest: pick.selected ? { name: pick.selected.name, reason: pick.reason } : null,
    launches,
    enqueueJobs: enqueueJobs.slice(0, MAX_CHILD_JOBS),
    note: 'Approved opportunities queue internal draft jobs only. Nothing was sent, published or spent; launch is not claimed until website/channel/payment evidence is verified live.',
  };
}

export async function ceoCycle(job, at) {
  return planCeoCycle(job?.payload || {}, at);
}

/** Daily briefing job: builds the real-data briefing, stores it as this
 *  job's result (no message, no alarm), and queues tomorrow's briefing
 *  with a date idempotency key so the chain can never double-book. */
export async function dailyBriefing(job, at) {
  const payload = job?.payload || {};
  const businessId = text(payload.businessId || job?.business_id, 80) || undefined;
  const timeZone = validTimeZone(text(payload.timezone, 60) || 'Asia/Qatar');
  const hour = Number.isInteger(payload.briefingHour) ? payload.briefingHour : 6;
  const workspace = payload.workspace && typeof payload.workspace === 'object' && !Array.isArray(payload.workspace)
    ? payload.workspace : {};
  const nextRunAt = nextDailyRunAt(at, { hour, minute: 0, timeZone });
  const nextPayload = { businessId: businessId || null, timezone: timeZone, briefingHour: hour, workspace };
  const workspaceTooLarge = Buffer.byteLength(JSON.stringify(nextPayload)) > MAX_WORKSPACE_BYTES;
  if (workspaceTooLarge) nextPayload.workspace = {};
  return {
    ok: true,
    type: 'daily_briefing',
    at,
    approvalRequired: false,
    sent: false,
    alarmSet: false,
    briefing: buildBriefing(workspace, { businessId, at }),
    nextRunAt,
    enqueueJobs: [{
      type: 'daily_briefing',
      businessId: businessId || null,
      runAt: nextRunAt,
      idempotencyKey: `daily-briefing-${nextRunAt.slice(0, 10)}-${slugifyKey(timeZone)}`,
      payload: nextPayload,
    }],
    note: workspaceTooLarge
      ? 'Briefing stored as job result only; workspace was too large to carry into tomorrow\'s job, so tomorrow rebuilds from an empty workspace unless re-queued with fresh records.'
      : 'Briefing stored as job result only. No message or alarm was sent; tomorrow\'s briefing is queued.',
  };
}

export const CEO_HANDLERS = Object.freeze({
  ceo_cycle: ceoCycle,
  daily_briefing: dailyBriefing,
});
