import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workerConfig, runWorkerOnce, createSupabaseStore } from './worker.mjs';

const AT = '2026-12-24T17:40:00.000Z';
const job = (over = {}) => ({
  id: 'job-1', type: 'heartbeat', kind: 'internal', status: 'queued',
  attempts: 0, max_attempts: 3, run_at: AT, created_at: AT, ...over,
});

function fakeStore({ due = [], expired = [] } = {}) {
  const calls = [];
  return {
    calls,
    async heartbeat(id, at, done) { calls.push(['heartbeat', id, done]); },
    async expiredRunning() { return expired; },
    async recover(j) { calls.push(['recover', j.id]); return true; },
    async dueJobs() { return due; },
    async claim(j, workerId) {
      calls.push(['claim', j.id]);
      return { ...j, status: 'running', attempts: j.attempts + 1, worker_id: workerId, claim_token: 'tok' };
    },
    async complete(j, at, result) { calls.push(['complete', j.id, result]); return true; },
    async fail(j, at, error) { calls.push(['fail', j.id, String(error.message)]); return { ok: true, deadLettered: false }; },
  };
}

test('config names missing env without values, disabled switch works', () => {
  assert.deepEqual(workerConfig({}).missing, ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
  assert.equal(workerConfig({ WORKER_ENABLED: 'false' }).enabled, false);
  assert.equal(workerConfig({ SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'k' }).url, 'https://x.supabase.co');
});

test('idle tick still writes heartbeat (proof of life)', async () => {
  const store = fakeStore();
  const s = await runWorkerOnce({ store, workerId: 'w1', at: AT });
  assert.equal(s.idle, true);
  assert.deepEqual(store.calls, [['heartbeat', 'w1', 0]]);
});

test('external jobs stay queued untouched, internal job completes', async () => {
  const store = fakeStore({ due: [job({ id: 'ext', kind: 'external' }), job()] });
  const s = await runWorkerOnce({ store, workerId: 'w1', at: AT });
  assert.equal(s.blockedExternal, 1);
  assert.equal(s.completed, 1);
  assert.ok(!store.calls.some((c) => c[1] === 'ext'));
});

test('unknown internal type fails with retry, never faked success', async () => {
  const store = fakeStore({ due: [job({ type: 'mystery' })] });
  const s = await runWorkerOnce({ store, workerId: 'w1', at: AT });
  assert.equal(s.failed, 1);
  assert.equal(s.completed, 0);
});

test('expired leases recovered before claiming', async () => {
  const store = fakeStore({ expired: [job({ id: 'old', status: 'running' })], due: [job()] });
  const s = await runWorkerOnce({ store, workerId: 'w1', at: AT });
  assert.equal(s.recovered, 1);
  assert.equal(store.calls[0][0], 'recover');
});

test('batch B followup_draft job completes with an unsent draft', async () => {
  const store = fakeStore({
    due: [job({
      type: 'followup_draft',
      payload: { leads: [{ id: 'l1', name: 'Glow Salon', stage: 'Contacted', nextFollowUpAt: '2026-12-24T00:00:00.000Z' }] },
    })],
  });
  const s = await runWorkerOnce({ store, workerId: 'w1', at: AT });
  assert.equal(s.completed, 1);
  const complete = store.calls.find((c) => c[0] === 'complete');
  assert.equal(complete[2].sent, false);
  assert.equal(complete[2].drafts.length, 1);
});

test('supabase claim is guarded on queued status', async () => {
  const seen = [];
  const store = createSupabaseStore({
    url: 'https://x.supabase.co', serviceRoleKey: 'k',
    fetchImpl: async (url, opts) => {
      seen.push([url, opts.method]);
      return { ok: true, text: async () => JSON.stringify([{ ...job(), status: 'running' }]) };
    },
  });
  const claimed = await store.claim(job(), 'w1', AT);
  assert.ok(claimed.claim_token);
  assert.match(seen[0][0], /status=eq\.queued/);
  assert.equal(seen[0][1], 'PATCH');
});

test('batch C ceo_cycle enqueues child draft jobs for approved opportunity', async () => {
  const store = fakeStore({
    due: [job({
      type: 'ceo_cycle', user_id: 'user-1',
      payload: { opportunities: [{ id: 'glow', name: 'Glow Bookings', ownerApproved: true }], workspace: {} },
    })],
  });
  const enqueued = [];
  store.enqueueJobs = async (userId, specs) => { enqueued.push([userId, specs]); return specs; };
  const s = await runWorkerOnce({ store, workerId: 'w1', at: AT });
  assert.equal(s.completed, 1);
  assert.equal(s.enqueued, 4);
  assert.equal(enqueued[0][0], 'user-1');
  assert.deepEqual(enqueued[0][1].map((x) => x.type), ['research_draft', 'content_draft', 'launch_draft', 'briefing_draft']);
  const complete = store.calls.find((c) => c[0] === 'complete');
  assert.equal(complete[2].enqueuedCount, 4);
  assert.equal(complete[2].sent, false);
});
