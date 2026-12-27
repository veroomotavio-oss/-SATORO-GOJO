// Batch B — execution wiring: internal draft jobs.
//
// The worker previously only ran heartbeat/noop/discovery. These handlers
// turn queued internal jobs into real drafts from the existing domain
// modules (briefing, CRM follow-ups, marketing content, research). Drafts
// only: nothing here sends, publishes, spends or contacts anyone. Every
// outward-facing draft is returned with approvalRequired: true and an
// explicit sent/published: false so the owner approves the exact text
// before any channel is used. Meta/WhatsApp remain skipped by the owner;
// Brave remains later (free fallback research is labelled as such).

import { buildBriefing } from '../src/briefing.mjs';
import { followUpReminders } from '../src/sales-crm.mjs';
import { createContentItem, publishGate } from '../src/marketing.mjs';
import { searchResearch } from './free-search.mjs';
import { CEO_JOB_TYPES } from './ceo-loop.mjs';
import { LAUNCH_JOB_TYPES } from './launch-draft.mjs';

export const DRAFT_JOB_TYPES = Object.freeze([
  'briefing_draft',
  'followup_draft',
  'content_draft',
  'research_draft',
]);

const MAX_LEADS = 200;
const MAX_DRAFTS = 10;
const MAX_WORKSPACE_BYTES = 200_000;

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const rows = (v, max) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object').slice(0, max) : []);

/** Validate an enqueue request. Internal draft types only — external
 *  kinds, unknown types and oversized payloads are rejected, never queued. */
export function validateJobRequest(body = {}) {
  const type = text(body.type, 40);
  if (!DRAFT_JOB_TYPES.includes(type) && !CEO_JOB_TYPES.includes(type) && !LAUNCH_JOB_TYPES.includes(type) && type !== 'discovery' && type !== 'heartbeat') {
    return { ok: false, error: `Job type must be one of: ${[...DRAFT_JOB_TYPES, ...CEO_JOB_TYPES, ...LAUNCH_JOB_TYPES, 'discovery', 'heartbeat'].join(', ')}.` };
  }
  const payload = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : {};
  if (Buffer.byteLength(JSON.stringify(payload)) > MAX_WORKSPACE_BYTES) {
    return { ok: false, error: 'Job payload is too large.' };
  }
  const businessId = text(body.businessId, 80) || null;
  const idempotencyKey = text(body.idempotencyKey, 120) || null;
  if (idempotencyKey && !/^[a-zA-Z0-9_-]+$/.test(idempotencyKey)) {
    return { ok: false, error: 'Idempotency key may only contain letters, numbers, dashes and underscores.' };
  }
  let runAt = null;
  if (body.runAt !== undefined && body.runAt !== null) {
    const parsed = Date.parse(body.runAt);
    if (!Number.isFinite(parsed)) return { ok: false, error: 'runAt must be a valid date/time.' };
    runAt = new Date(parsed).toISOString();
  }
  return { ok: true, type, payload, businessId, idempotencyKey, runAt };
}

export async function briefingDraft(job, at) {
  const payload = job?.payload || {};
  const workspace = payload.workspace && typeof payload.workspace === 'object' && !Array.isArray(payload.workspace)
    ? payload.workspace : {};
  const businessId = text(payload.businessId || job?.business_id, 80) || undefined;
  return {
    ok: true,
    type: 'briefing_draft',
    at,
    approvalRequired: false,
    sent: false,
    briefing: buildBriefing(workspace, { businessId, at }),
  };
}

export async function followupDraft(job, at) {
  const payload = job?.payload || {};
  const leads = rows(payload.leads, MAX_LEADS);
  const brand = text(payload.brand, 60) || 'Satoro';
  const due = followUpReminders(leads, { at, withinDays: 0 }).slice(0, MAX_DRAFTS);
  const byId = new Map(leads.map((l) => [l.id, l]));
  const drafts = due.map((reminder) => {
    const lead = byId.get(reminder.leadId) || {};
    const name = text(lead.name || lead.businessName, 120) || 'there';
    return {
      leadId: reminder.leadId ?? null,
      businessName: name,
      dueAt: reminder.dueAt,
      overdue: reminder.overdue,
      channel: reminder.channel,
      text: `Hi ${name}, ${brand} again. Just checking if you want me to send the free demo for your business? No payment needed to see it.`,
      approvalRequired: true,
      sent: false,
    };
  });
  return {
    ok: true,
    type: 'followup_draft',
    at,
    approvalRequired: drafts.length > 0,
    sent: false,
    dueCount: due.length,
    drafts,
    note: 'Drafts only. Nothing was sent; owner approves exact text and channel first.',
  };
}

export async function contentDraft(job, at) {
  const payload = job?.payload || {};
  const title = text(payload.title, 140);
  if (!title) throw new Error('content_draft requires payload.title');
  const item = createContentItem({
    businessId: text(payload.businessId || job?.business_id, 80) || null,
    type: text(payload.contentType, 20) || 'Post',
    channel: text(payload.channel, 30) || 'Instagram',
    title,
    caption: text(payload.caption, 2200),
    hashtags: Array.isArray(payload.hashtags)
      ? payload.hashtags.filter((h) => typeof h === 'string').slice(0, 30).map((h) => h.slice(0, 60))
      : [],
    mediaFileIds: Array.isArray(payload.mediaFileIds)
      ? payload.mediaFileIds.filter((m) => typeof m === 'string').slice(0, 20).map((m) => m.slice(0, 120))
      : [],
    createdAt: at,
  });
  const gate = publishGate(item);
  return {
    ok: true,
    type: 'content_draft',
    at,
    approvalRequired: true,
    published: false,
    content: item,
    publishGate: gate,
    note: 'Draft only. Nothing was scheduled or published.',
  };
}

export async function researchDraft(job, at, searchImpl = searchResearch) {
  const query = text(job?.payload?.query, 200);
  if (!query) throw new Error('research_draft requires payload.query');
  const result = await searchImpl(query);
  return {
    ok: true,
    type: 'research_draft',
    at,
    approvalRequired: false,
    sent: false,
    query,
    research: result,
    note: 'Evidence is labelled by mode; weak/hypothesis results are not proof of demand.',
  };
}

export const DRAFT_HANDLERS = Object.freeze({
  briefing_draft: briefingDraft,
  followup_draft: followupDraft,
  content_draft: contentDraft,
  research_draft: researchDraft,
});
