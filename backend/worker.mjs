// SATORO GOJO background worker — free deployment route (item 7).
//
// Runs as a short-lived poller: GitHub Actions cron (free on this public
// repo) executes `node backend/worker.mjs --once` every 15 minutes. No paid
// Render background worker, no always-on host. See docs/WORKER_DEPLOY_FREE.md.
//
// Safety: only INTERNAL jobs execute here. External jobs (WhatsApp, Meta,
// payments, ...) stay queued untouched — attempts are never burned — until
// their official integration is verified-connected and an approval receipt
// exists (items 8-10). This process holds no provider credentials and makes
// no external calls besides Supabase REST with the service-role key from the
// host secret store (GitHub Actions secrets). Secrets never live in job rows.

import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { searchResearch } from './free-search.mjs';
import { autonomousQueries, summariseResearchRun } from '../src/brave-research.mjs';
import { DRAFT_HANDLERS } from './job-drafts.mjs';
import { CEO_HANDLERS } from './ceo-loop.mjs';
import { LAUNCH_HANDLERS } from './launch-draft.mjs';

const LEASE_MS = 10 * 60_000;
const BACKOFF_BASE_SECONDS = 60;

export function workerConfig(env = process.env) {
  const url = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const missing = [];
  if (!url) missing.push('SUPABASE_URL');
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return {
    url,
    serviceRoleKey,
    missing,
    enabled: (env.WORKER_ENABLED || 'true').trim().toLowerCase() !== 'false',
    workerId: (env.WORKER_ID || '').trim() || `gh-actions-${randomUUID().slice(0, 8)}`,
    loop: env.WORKER_LOOP === '1',
    pollMs: Math.max(15_000, Number(env.WORKER_POLL_MS) || 60_000),
  };
}

/** Supabase PostgREST store. Every state change is a guarded UPDATE:
 *  claim only from `queued`, complete/fail only by the lease owner before
 *  expiry. Zero rows back = the race/lease was lost; nothing is faked. */
export function createSupabaseStore({ url, serviceRoleKey, fetchImpl = fetch }) {
  const headers = {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
    'content-type': 'application/json',
    prefer: 'return=representation',
  };
  async function request(path, { method = 'GET', body, prefer } = {}) {
    const res = await fetchImpl(`${url}/rest/v1/${path}`, {
      method,
      headers: prefer ? { ...headers, prefer } : headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`supabase ${method} ${path.split('?')[0]} -> ${res.status}`);
    const text = await res.text();
    return text ? JSON.parse(text) : [];
  }
  const enc = encodeURIComponent;
  return {
    async heartbeat(workerId, at, jobsDone) {
      await request('gojo_worker_heartbeats?on_conflict=worker_id', {
        method: 'POST',
        body: [{ worker_id: workerId, last_seen_at: at, jobs_done: jobsDone }],
      });
    },
    async expiredRunning(at) {
      return request(
        `gojo_worker_jobs?status=eq.running&lease_expires_at=lt.${enc(at)}&order=lease_expires_at.asc&limit=20`,
      );
    },
    async recover(job, at) {
      const exhausted = job.attempts >= job.max_attempts;
      const rows = await request(
        `gojo_worker_jobs?id=eq.${enc(job.id)}&status=eq.running&lease_expires_at=lt.${enc(at)}`,
        {
          method: 'PATCH',
          body: {
            status: exhausted ? 'dead_letter' : 'queued',
            worker_id: null,
            claim_token: null,
            lease_expires_at: null,
            last_error: 'lease_expired_recovered',
            run_at: exhausted
              ? job.run_at
              : new Date(Date.parse(at) + BACKOFF_BASE_SECONDS * 1000).toISOString(),
            updated_at: at,
          },
        },
      );
      return rows.length > 0;
    },
    // Batch C: queue internal child jobs (CEO loop / daily briefing chain).
    // Idempotency-keyed with ignore-duplicates, so a retried parent job can
    // never double-book launch prep or tomorrow's briefing.
    async enqueueJobs(userId, specs, at) {
      const rows = specs.map((spec) => ({
        user_id: userId,
        business_id: spec.businessId || null,
        type: spec.type,
        kind: 'internal',
        payload: spec.payload || {},
        idempotency_key: spec.idempotencyKey || null,
        run_at: spec.runAt || at,
        status: 'queued',
      }));
      return request('gojo_worker_jobs?on_conflict=user_id,idempotency_key', {
        method: 'POST',
        body: rows,
        prefer: 'return=representation,resolution=ignore-duplicates',
      });
    },
    async dueJobs(at) {
      return request(
        `gojo_worker_jobs?status=eq.queued&run_at=lte.${enc(at)}&order=run_at.asc,created_at.asc&limit=10`,
      );
    },
    async claim(job, workerId, at) {
      const claimToken = randomUUID();
      const rows = await request(`gojo_worker_jobs?id=eq.${enc(job.id)}&status=eq.queued`, {
        method: 'PATCH',
        body: {
          status: 'running',
          attempts: job.attempts + 1,
          worker_id: workerId,
          claim_token: claimToken,
          heartbeat_at: at,
          started_at: at,
          lease_expires_at: new Date(Date.parse(at) + LEASE_MS).toISOString(),
          updated_at: at,
        },
      });
      return rows.length ? { ...rows[0], claim_token: claimToken } : null;
    },
    async complete(job, at, result) {
      const rows = await request(
        `gojo_worker_jobs?id=eq.${enc(job.id)}&status=eq.running&worker_id=eq.${enc(job.worker_id)}&claim_token=eq.${enc(job.claim_token)}&lease_expires_at=gt.${enc(at)}`,
        {
          method: 'PATCH',
          body: {
            status: 'succeeded',
            result,
            finished_at: at,
            worker_id: null,
            claim_token: null,
            lease_expires_at: null,
            updated_at: at,
          },
        },
      );
      return rows.length > 0;
    },
    async fail(job, at, error) {
      const exhausted = job.attempts >= job.max_attempts;
      const backoff = BACKOFF_BASE_SECONDS * 2 ** Math.max(0, job.attempts - 1);
      const rows = await request(
        `gojo_worker_jobs?id=eq.${enc(job.id)}&status=eq.running&worker_id=eq.${enc(job.worker_id)}&claim_token=eq.${enc(job.claim_token)}&lease_expires_at=gt.${enc(at)}`,
        {
          method: 'PATCH',
          body: {
            status: exhausted ? 'dead_letter' : 'queued',
            last_error: String(error?.message || error || 'handler_failed').slice(0, 500),
            run_at: exhausted
              ? job.run_at
              : new Date(Date.parse(at) + backoff * 1000).toISOString(),
            finished_at: exhausted ? at : null,
            worker_id: null,
            claim_token: null,
            lease_expires_at: null,
            updated_at: at,
          },
        },
      );
      return { ok: rows.length > 0, deadLettered: exhausted && rows.length > 0 };
    },
  };
}

/** Internal handlers only. No external effect, no credentials, no network. */
export const INTERNAL_HANDLERS = Object.freeze({
  heartbeat: async (job, at) => ({ ok: true, type: 'heartbeat', at }),
  noop: async (job, at) => ({ ok: true, type: 'noop', at }),
  // Autonomous live research refresh. Brave first when BRAVE_API_KEY is in
  // host secrets; otherwise free GDELT/Wikimedia fallback (no card/key).
  // No sources => hypothesis_only summary, nothing launched or sent.
  // Budget guard: max 3 queries/run (see src/brave-research.mjs).
  discovery: async (job, at) => {
    const market = typeof job?.payload?.market === 'string' ? job.payload.market.slice(0, 40) : 'Kenya';
    const queries = autonomousQueries({ at, market });
    const results = [];
    for (const query of queries) results.push(await searchResearch(query));
    return summariseResearchRun(results, at);
  },
  // Batch B draft jobs: briefing / follow-up / content / research drafts
  // from existing domain modules. Drafts only, approvalRequired on every
  // outward-facing draft, nothing sent or published (see job-drafts.mjs).
  ...DRAFT_HANDLERS,
  // Batch C CEO loop + daily briefing chain (see ceo-loop.mjs). Approved
  // opportunities queue internal draft jobs; briefing reschedules itself.
  ...CEO_HANDLERS,
  // Batch D creation: launch_draft demo artifact + growth plan, draft
  // only, approval-gated, nothing published/hosted/spent (launch-draft.mjs).
  ...LAUNCH_HANDLERS,
});

export async function runWorkerOnce({ store, workerId, at = new Date().toISOString(), handlers = INTERNAL_HANDLERS }) {
  const summary = { recovered: 0, blockedExternal: 0, claimed: 0, completed: 0, failed: 0, deadLettered: 0, enqueued: 0, idle: false };
  for (const job of await store.expiredRunning(at)) {
    if (await store.recover(job, at)) summary.recovered += 1;
  }
  const due = await store.dueJobs(at);
  summary.blockedExternal = due.filter((j) => j.kind === 'external').length;
  const next = due.find((j) => j.kind !== 'external');
  if (!next) {
    summary.idle = true;
    await store.heartbeat(workerId, at, 0);
    return summary;
  }
  const claimed = await store.claim(next, workerId, at);
  if (!claimed) { // another worker won the race; not an error
    summary.idle = true;
    await store.heartbeat(workerId, at, 0);
    return summary;
  }
  summary.claimed = 1;
  const handler = handlers[claimed.type];
  try {
    if (!handler) throw new Error(`no internal handler for job type: ${claimed.type}`);
    let result = await handler(claimed, at);
    const specs = Array.isArray(result?.enqueueJobs) ? result.enqueueJobs.slice(0, 20) : [];
    if (specs.length && typeof store.enqueueJobs === 'function' && claimed.user_id) {
      const inserted = await store.enqueueJobs(claimed.user_id, specs, at);
      summary.enqueued = Array.isArray(inserted) ? inserted.length : 0;
      result = {
        ...result,
        enqueueJobs: undefined,
        enqueuedCount: summary.enqueued,
        enqueuedKeys: specs.map((s) => s.idempotencyKey).filter(Boolean),
      };
    }
    if (await store.complete(claimed, at, result)) summary.completed = 1;
    else summary.failed = 1; // lease lost mid-run: do not claim success
  } catch (error) {
    const { ok, deadLettered } = await store.fail(claimed, at, error);
    if (ok) summary.failed = 1;
    if (deadLettered) summary.deadLettered = 1;
  }
  await store.heartbeat(workerId, at, summary.completed);
  return summary;
}

async function main() {
  const config = workerConfig();
  if (!config.enabled) {
    console.log('worker disabled (WORKER_ENABLED=false); nothing run');
    return;
  }
  if (config.missing.length) {
    console.error(`worker not configured; missing env names: ${config.missing.join(', ')}`);
    process.exitCode = 2;
    return;
  }
  const store = createSupabaseStore(config);
  do {
    const summary = await runWorkerOnce({ store, workerId: config.workerId });
    console.log(`worker tick ${JSON.stringify(summary)}`);
    if (config.loop) await new Promise((r) => setTimeout(r, config.pollMs));
  } while (config.loop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`worker failed: ${error.message}`);
    process.exitCode = 1;
  });
}
