import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { getDeletedNoteIds, hasDeleteEditConflict, mergeNotes } from '../src/workspace-merge.mjs';

const TOKEN = 'test-gojo-token';
let backend;
let provider;
let baseUrl;
let failNextProviderRequest = false;
let dropNextProviderConnection = false;
let unsupportedOpportunityNext = false;

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForHealth(url, child) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Backend exited before becoming ready.');
    try {
      const response = await fetch(url + '/health');
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Backend did not become ready.');
}

before(async () => {
  const providerPort = await freePort();
  const backendPort = await freePort();
  provider = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const payload = JSON.parse(raw || '{}');
    if (dropNextProviderConnection) {
      dropNextProviderConnection = false;
      req.socket.destroy();
      return;
    }
    if (failNextProviderRequest) {
      failNextProviderRequest = false;
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Temporary provider overload.' } }));
      return;
    }
    const system = payload.messages?.[0]?.content || '';
    let content;
    if (system.includes('execution engine')) {
      content = JSON.stringify({ summary: 'Execution test passed.', agentResults: [{ agent: 'Research Agent', title: 'Market notes', deliverable: 'Draft research notes.', nextTasks: ['Verify sources'], needsExternalVerification: ['Current market size'] }], approvalRequired: ['Approve any publication.'] });
    } else if (system.includes('opportunity discovery research analyst')) {
      const unsupported = unsupportedOpportunityNext;
      unsupportedOpportunityNext = false;
      content = JSON.stringify({ summary:'Three ideas prepared; assumptions require validation.', opportunities:[0,1,2].map(i=>({title:'Zero-cost service '+i,audience:'Local small businesses',problem:'Time-consuming admin',idea:unsupported && i === 0 ? 'Offer an age-restricted intoxicating product' : 'Offer a simple service',startupCost:'No upfront spend assumed; verify requirements.',zeroCapitalPath:'Pre-sell a small pilot before committing costs.',validationSteps:['Interview potential customers','Test a sample offer'],risks:['Demand is unverified'],evidenceNeeded:['Current local demand']})) });
    } else if (system.includes('CEO planning agent')) {
      content = JSON.stringify({ summary: 'Plan test passed.', firstStep: 'Validate the idea.', workstreams: [{ agent: 'Research Agent', title: 'Research demand', objective: 'Assess customer demand.', tasks: ['Identify audience', 'Compare alternatives'] }], risks: ['Assumptions need validation.'], approvalRequired: ['Approve publishing.'] });
    } else {
      content = 'GOJO chat test reply.';
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => provider.listen(providerPort, '127.0.0.1', resolve));
  const backendPortValue = String(backendPort);
  const providerUrl = `http://127.0.0.1:${providerPort}/v1`;
  baseUrl = `http://127.0.0.1:${backendPort}`;
  backend = spawn(process.execPath, ['backend/server.mjs'], {
    env: { ...process.env, PORT: backendPortValue, HOST: '127.0.0.1', GOJO_ACCESS_TOKEN: TOKEN, AI_API_KEY: 'test-provider-key', AI_MODEL: 'test-model', AI_BASE_URL: providerUrl, ALLOWED_ORIGINS: 'https://app.example.test', RENDER_GIT_COMMIT: 'test-render-commit' },
    stdio: 'ignore',
  });
  await waitForHealth(baseUrl, backend);
});

after(async () => {
  if (backend && backend.exitCode === null) backend.kill('SIGTERM');
  if (provider?.listening) await new Promise(resolve => provider.close(resolve));
});

test('health reports configuration without exposing secrets', async () => {
  const response = await fetch(baseUrl + '/health');
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.commit, 'test-render-commit');
  assert.equal(data.aiConfigured, true);
  assert.equal(data.aiProvider, 'openai');
  assert.equal(data.aiModel, 'test-model');
  assert.equal(data.authenticationConfigured, true);
  assert.equal(data.cloudConfigured, false);
  assert.ok(Array.isArray(data.cloudConfigIssues));
  assert.ok(data.cloudConfigIssues.every(x => /^[A-Z_]+_(missing|invalid|identical)$/.test(x)));
  assert.equal(JSON.stringify(data).includes(TOKEN), false);
});


test('jobs endpoint requires backend auth and a signed-in user, health lists draft types', async () => {
  const health = await (await fetch(baseUrl + '/health')).json();
  assert.ok(health.workerDraftJobTypes.includes('briefing_draft'));
  assert.ok(health.workerDraftJobTypes.includes('followup_draft'));
  assert.ok(health.workerDraftJobTypes.includes('ceo_cycle'));
  assert.ok(health.workerCeoJobTypes.includes('daily_briefing'));
  assert.ok(health.workerDraftJobTypes.includes('launch_draft'));
  assert.ok(health.workerLaunchJobTypes.includes('launch_draft'));
  const noUser = await fetch(baseUrl + '/api/jobs', {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'briefing_draft', payload: {} }),
  });
  assert.equal(noUser.status, 401);
  assert.match((await noUser.json()).error, /Sign in/);
});

test('CORS allows only explicitly configured browser origins', async () => {
  const allowed = await fetch(baseUrl + '/health', { headers: { origin: 'https://app.example.test' } });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://app.example.test');

  const denied = await fetch(baseUrl + '/health', { headers: { origin: 'https://untrusted.example' } });
  const data = await denied.json();
  assert.equal(denied.status, 403);
  assert.match(data.error, /Origin not allowed/i);

  const preflight = await fetch(baseUrl + '/api/chat', {
    method: 'OPTIONS',
    headers: { origin: 'https://untrusted.example', 'access-control-request-method': 'POST' },
  });
  assert.equal(preflight.status, 403);
});

test('API responses include baseline browser security headers', async () => {
  const response = await fetch(baseUrl + '/health');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');

  const preflight = await fetch(baseUrl + '/api/chat', {
    method: 'OPTIONS',
    headers: { origin: 'https://app.example.test', 'access-control-request-method': 'POST' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(preflight.headers.get('x-frame-options'), 'DENY');
});

test('malformed JSON requests return HTTP 400 instead of a server error', async () => {
  const response = await fetch(baseUrl + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: '{"message":',
  });
  const data = await response.json();
  assert.equal(response.status, 400);
  assert.match(data.error, /JSON|Unexpected|end/i);
});

test('AI endpoint rejects oversized request bodies with HTTP 413', async () => {
  const response = await fetch(baseUrl + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ message: 'x'.repeat(25 * 1024) }),
  });
  const data = await response.json();
  assert.equal(response.status, 413);
  assert.match(data.error, /too large/i);
});

test('AI endpoints reject requests without a valid bearer token', async () => {
  const response = await fetch(baseUrl + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Hello' }),
  });
  assert.equal(response.status, 401);
});

test('authentication rejects incorrect tokens of matching, different and Unicode byte lengths', async () => {
  // HTTP header values are ByteStrings, so use a Latin-1 character that
  // expands to multiple UTF-8 bytes instead of a surrogate-pair emoji.
  const sameCharacterLengthDifferentBytes = 'é' + 'x'.repeat(TOKEN.length - 1);
  assert.equal(sameCharacterLengthDifferentBytes.length, TOKEN.length);
  assert.notEqual(Buffer.byteLength(sameCharacterLengthDifferentBytes), Buffer.byteLength(TOKEN));
  for (const supplied of ['x'.repeat(TOKEN.length), 'short', sameCharacterLengthDifferentBytes]) {
    const response = await fetch(baseUrl + '/api/status', {
      headers: { authorization: 'Bearer ' + supplied },
    });
    assert.equal(response.status, 401);
  }
});

test('authenticated status endpoint confirms token validity and AI readiness', async () => {
  const denied = await fetch(baseUrl + '/api/status');
  assert.equal(denied.status, 401);
  const response = await fetch(baseUrl + '/api/status', { headers: { authorization: `Bearer ${TOKEN}` } });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.authenticated, true);
  assert.equal(data.aiConfigured, true);
});

test('chat endpoint returns the AI provider response', async () => {
  const response = await fetch(baseUrl + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ message: 'Hello GOJO' }),
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.reply, 'GOJO chat test reply.');
  assert.equal(data.model, 'test-model');
});

test('OpenAI chat retries a transient provider overload once', async () => {
  failNextProviderRequest = true;
  const response = await fetch(baseUrl + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ message: 'Retry after temporary provider overload' }),
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.reply, 'GOJO chat test reply.');
});

test('OpenAI chat retries a transient provider network failure once', async () => {
  dropNextProviderConnection = true;
  const response = await fetch(baseUrl + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ message: 'Retry after temporary network failure' }),
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.reply, 'GOJO chat test reply.');
});

test('AI gateway caps concurrent provider requests', async () => {
  const requests = Array.from({ length: 6 }, (_, index) => fetch(baseUrl + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ message: 'Concurrency check ' + index }),
  }));
  const responses = await Promise.all(requests);
  assert.equal(responses.filter(response => response.status === 200).length, 4);
  assert.equal(responses.filter(response => response.status === 429).length, 2);
});

test('planner returns specialist workstreams', async () => {
  const response = await fetch(baseUrl + '/api/plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ goal: 'Research a small online business idea' }),
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.plan.workstreams[0].agent, 'Research Agent');
  assert.equal(data.plan.workstreams[0].tasks.length, 2);
});

test('execution rejects invalid workstreams and returns specialist drafts', async () => {
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` };
  const invalid = await fetch(baseUrl + '/api/execute', {
    method: 'POST', headers,
    body: JSON.stringify({ goal: 'Build a plan', workstreams: [{ agent: 'Unknown Agent', title: 'Bad', objective: 'Bad', tasks: [] }] }),
  });
  assert.equal(invalid.status, 400);
  const response = await fetch(baseUrl + '/api/execute', {
    method: 'POST', headers,
    body: JSON.stringify({ goal: 'Research an online business idea', workstreams: [{ agent: 'Research Agent', title: 'Market research', objective: 'Draft research', tasks: ['Identify audience'] }] }),
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.run.agentResults[0].agent, 'Research Agent');
  assert.match(data.run.agentResults[0].deliverable, /research notes/i);
});


test('cloud account routes report missing Supabase configuration clearly', async () => {
  const response = await fetch(baseUrl + '/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ email: 'owner@example.com', password: 'test-password-123' }),
  });
  const data = await response.json();
  assert.equal(response.status, 503);
  assert.match(data.error, /Cloud accounts are not configured/i);
});

test('cloud workspace rejects requests without a Supabase user session', async () => {
  const response = await fetch(baseUrl + '/api/workspace', {
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  const data = await response.json();
  assert.equal(response.status, 401);
  assert.match(data.error, /Sign in/i);
});


test('cloud agent history requires a valid cloud user session', async () => {
  const response = await fetch(baseUrl + '/api/runs', { headers: { authorization: `Bearer ${TOKEN}` } });
  assert.equal(response.status, 401);
});

test('cloud agent history is owner-scoped, idempotent and size-bounded', async () => {
  const supabasePort = await freePort();
  const backendPort = await freePort();
  const savedRuns = [];
  const supabaseMock = http.createServer(async (req, res) => {
    if (req.url === '/auth/v1/user') {
      const token = req.headers.authorization || '';
      const id = token === 'Bearer user-a-token' ? 'user-a-id' : token === 'Bearer user-b-token' ? 'user-b-id' : '';
      res.writeHead(id ? 200 : 401, { 'content-type': 'application/json' });
      res.end(JSON.stringify(id ? { id } : { message: 'Invalid token' }));
      return;
    }
    if (req.url?.startsWith('/rest/v1/gojo_agent_runs')) {
      if (req.method === 'POST') {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const incoming = JSON.parse(raw || '{}');
        const index = savedRuns.findIndex(row => row.user_id === incoming.user_id && row.client_run_id === incoming.client_run_id);
        const row = { id: index >= 0 ? savedRuns[index].id : 'db-run-' + (savedRuns.length + 1), ...incoming, created_at: '2026-12-24T00:00:00.000Z' };
        if (index >= 0) savedRuns[index] = row; else savedRuns.push(row);
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify([row]));
        return;
      }
      const match = req.url.match(/user_id=eq\.([^&]+)/);
      const userId = match ? decodeURIComponent(match[1]) : '';
      const rows = savedRuns.filter(row => row.user_id === userId);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(rows));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => supabaseMock.listen(supabasePort, '127.0.0.1', resolve));
  const backendPortValue = String(backendPort);
  const child = spawn(process.execPath, ['backend/server.mjs'], {
    env: {
      ...process.env,
      PORT: backendPortValue,
      HOST: '127.0.0.1',
      GOJO_ACCESS_TOKEN: TOKEN,
      AI_API_KEY: 'test-provider-key',
      AI_MODEL: 'test-model',
      AI_BASE_URL: 'http://127.0.0.1:1/v1',
      SUPABASE_URL: 'http://127.0.0.1:' + supabasePort,
      SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    },
    stdio: 'ignore',
  });
  const url = 'http://127.0.0.1:' + backendPort;
  const headersFor = userToken => ({
    authorization: 'Bearer ' + TOKEN,
    'x-gojo-user-token': userToken,
    'content-type': 'application/json',
  });
  try {
    await waitForHealth(url, child);
    const payload = {
      clientRunId: 'local-run-12345',
      goal: 'Launch a small online service',
      summary: 'Initial launch plan',
      agentResults: [{ agent: 'Research Agent', title: 'Audience research', deliverable: 'x'.repeat(25 * 1024), nextTasks: ['Validate demand'], needsExternalVerification: ['Current market size'] }],
      approvalRequired: ['Approve any external publication.'],
    };
    const first = await fetch(url + '/api/runs', { method: 'POST', headers: headersFor('user-a-token'), body: JSON.stringify(payload) });
    assert.equal(first.status, 201);
    const firstData = await first.json();
    assert.equal(firstData.saved, true);
    assert.equal(savedRuns.length, 1);
    assert.equal(savedRuns[0].agent_results[0].deliverable.length, 7000);

    const duplicate = await fetch(url + '/api/runs', { method: 'POST', headers: headersFor('user-a-token'), body: JSON.stringify(payload) });
    assert.equal(duplicate.status, 201);
    assert.equal(savedRuns.length, 1);

    const ownerRead = await fetch(url + '/api/runs', { headers: headersFor('user-a-token') });
    const ownerData = await ownerRead.json();
    assert.equal(ownerRead.status, 200);
    assert.equal(ownerData.runs.length, 1);
    assert.equal(ownerData.runs[0].client_run_id, payload.clientRunId);

    const otherOwnerRead = await fetch(url + '/api/runs', { headers: headersFor('user-b-token') });
    const otherOwnerData = await otherOwnerRead.json();
    assert.equal(otherOwnerRead.status, 200);
    assert.equal(otherOwnerData.runs.length, 0);

    const invalid = await fetch(url + '/api/runs', {
      method: 'POST',
      headers: headersFor('user-a-token'),
      body: JSON.stringify({ ...payload, clientRunId: 'bad' }),
    });
    assert.equal(invalid.status, 400);
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    if (supabaseMock.listening) await new Promise(resolve => supabaseMock.close(resolve));
  }
});

test('cloud session refresh requires a refresh token', async () => {
  const response = await fetch(baseUrl + '/api/account/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({}),
  });
  const data = await response.json();
  assert.equal(response.status, 400);
  assert.match(data.error, /refresh token/i);
});


test('live AI provider test performs a real provider request and reports the configured model', async () => {
  const response = await fetch(baseUrl + '/api/ai/test', {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: '{}',
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.provider, 'openai');
  assert.equal(data.model, 'test-model');
});


test('AI gateway retries a provider timeout once', async () => {
  const providerPort = await freePort();
  const backendPort = await freePort();
  let firstRequest = true;
  const slowProvider = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    JSON.parse(raw || '{}');
    if (firstRequest) {
      firstRequest = false;
      await new Promise(resolve => setTimeout(resolve, 1_200));
    }
    if (res.destroyed) return;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: 'Recovered after provider timeout.' } }] }));
  });
  await new Promise(resolve => slowProvider.listen(providerPort, '127.0.0.1', resolve));
  const child = spawn(process.execPath, ['backend/server.mjs'], {
    env: {
      ...process.env,
      PORT: String(backendPort),
      HOST: '127.0.0.1',
      GOJO_ACCESS_TOKEN: TOKEN,
      AI_PROVIDER: 'openai',
      AI_API_KEY: 'test-provider-key',
      OPENAI_API_KEY: '',
      AI_MODEL: 'test-model',
      AI_BASE_URL: 'http://127.0.0.1:' + providerPort + '/v1',
      AI_REQUEST_TIMEOUT_MS: '1000',
    },
    stdio: 'ignore',
  });
  const url = 'http://127.0.0.1:' + backendPort;
  try {
    await waitForHealth(url, child);
    const response = await fetch(url + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ message: 'Retry after a temporary provider timeout' }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.reply, 'Recovered after provider timeout.');
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    if (slowProvider.listening) await new Promise(resolve => slowProvider.close(resolve));
  }
});

test('Gemini provider can be selected and verified independently of OpenAI', async () => {
  const providerPort = await freePort();
  const backendPort = await freePort();
  const geminiMock = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const payload = JSON.parse(raw || '{}');
    assert.ok(payload.contents?.length);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'GOJO Gemini connection verified.' }] } }] }));
  });
  await new Promise(resolve => geminiMock.listen(providerPort, '127.0.0.1', resolve));
  const child = spawn(process.execPath, ['backend/server.mjs'], {
    env: {
      ...process.env,
      PORT: String(backendPort),
      HOST: '127.0.0.1',
      GOJO_ACCESS_TOKEN: TOKEN,
      AI_PROVIDER: 'gemini',
      AI_API_KEY: '',
      OPENAI_API_KEY: '',
      GEMINI_API_KEY: 'test-gemini-key',
      GEMINI_BASE_URL: 'http://127.0.0.1:' + providerPort + '/v1beta',
      AI_MODEL: 'test-gemini-model',
    },
    stdio: 'ignore',
  });
  const url = 'http://127.0.0.1:' + backendPort;
  try {
    await waitForHealth(url, child);
    const response = await fetch(url + '/api/ai/test', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: '{}',
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.provider, 'gemini');
    assert.equal(data.model, 'test-gemini-model');
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    if (geminiMock.listening) await new Promise(resolve => geminiMock.close(resolve));
  }
});



test('Gemini switches to its fallback model after repeated network failures', async () => {
  const providerPort = await freePort();
  const backendPort = await freePort();
  let primaryAttempts = 0;
  const geminiMock = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    JSON.parse(raw || '{}');
    if (req.url.includes('/models/primary-model:')) {
      primaryAttempts += 1;
      req.socket.destroy();
      return;
    }
    assert.match(req.url, /fallback-model/);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Recovered through Gemini fallback.' }] } }] }));
  });
  await new Promise(resolve => geminiMock.listen(providerPort, '127.0.0.1', resolve));
  const child = spawn(process.execPath, ['backend/server.mjs'], {
    env: {
      ...process.env,
      PORT: String(backendPort),
      HOST: '127.0.0.1',
      GOJO_ACCESS_TOKEN: TOKEN,
      AI_PROVIDER: 'gemini',
      AI_API_KEY: '',
      OPENAI_API_KEY: '',
      GEMINI_API_KEY: 'test-gemini-key',
      GEMINI_BASE_URL: 'http://127.0.0.1:' + providerPort + '/v1beta',
      AI_MODEL: 'primary-model',
      AI_FALLBACK_MODEL: 'fallback-model',
    },
    stdio: 'ignore',
  });
  const url = 'http://127.0.0.1:' + backendPort;
  try {
    await waitForHealth(url, child);
    const response = await fetch(url + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ message: 'Test Gemini network recovery' }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.reply, 'Recovered through Gemini fallback.');
    assert.equal(data.model, 'fallback-model');
    assert.equal(primaryAttempts, 2);
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    if (geminiMock.listening) await new Promise(resolve => geminiMock.close(resolve));
  }
});

test('discovery returns exactly three structured zero-capital opportunity proposals', async () => {
  const response = await fetch(baseUrl + '/api/discover', { method:'POST', headers:{'content-type':'application/json',authorization:`Bearer ${TOKEN}`}, body:JSON.stringify({context:'Qatar; zero startup capital; online first'}) });
  const data = await response.json();
  assert.equal(response.status,200);
  assert.equal(data.discovery.opportunities.length,3);
  assert.match(data.discovery.opportunities[0].zeroCapitalPath,/Pre-sell/i);
  assert.ok(!JSON.stringify(data).includes(TOKEN));
});


test('cloud workspace rejects stale revisions and accepts the current revision', async () => {
  const supabasePort = await freePort();
  const backendPort = await freePort();
  let revision = 4;
  let storedData = { projects: [{ id: 'existing-project', name: 'Remote version' }] };
  const supabaseMock = http.createServer(async (req, res) => {
    if (req.url === '/auth/v1/user') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'user-1' }));
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/rest/v1/gojo_workspaces?')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([{ data: storedData, updated_at: '2026-12-24T00:00:00.000Z', revision }]));
      return;
    }
    if (req.method === 'POST' && req.url === '/rest/v1/rpc/gojo_save_workspace') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const payload = JSON.parse(raw || '{}');
      if (payload.p_user_id !== 'user-1' || payload.p_expected_revision !== revision) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('[]');
        return;
      }
      storedData = payload.p_data;
      revision += 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([{ data: storedData, updated_at: '2026-12-24T00:01:00.000Z', revision }]));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });
  await new Promise(resolve => supabaseMock.listen(supabasePort, '127.0.0.1', resolve));
  const child = spawn(process.execPath, ['backend/server.mjs'], {
    env: {
      ...process.env,
      PORT: String(backendPort),
      HOST: '127.0.0.1',
      GOJO_ACCESS_TOKEN: TOKEN,
      SUPABASE_URL: 'http://127.0.0.1:' + supabasePort,
      SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    },
    stdio: 'ignore',
  });
  const url = 'http://127.0.0.1:' + backendPort;
  const headers = { authorization: 'Bearer ' + TOKEN, 'x-gojo-user-token': 'valid-user-token', 'content-type': 'application/json' };
  try {
    await waitForHealth(url, child);
    const initial = await fetch(url + '/api/workspace', { headers });
    const initialData = await initial.json();
    assert.equal(initial.status, 200);
    assert.equal(initialData.revision, 4);

    const missingRevision = await fetch(url + '/api/workspace', {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: { projects: [{ id: 'missing-revision', name: 'Must not save' }] } }),
    });
    assert.equal(missingRevision.status, 400);
    assert.equal(revision, 4);
    assert.equal(storedData.projects[0].id, 'existing-project');

    const stale = await fetch(url + '/api/workspace', {
      method: 'POST',
      headers,
      body: JSON.stringify({ expectedRevision: 3, data: { projects: [{ id: 'stale', name: 'Stale' }] } }),
    });
    const staleData = await stale.json();
    assert.equal(stale.status, 409);
    assert.equal(staleData.conflict, true);
    assert.equal(revision, 4);
    assert.equal(storedData.projects[0].id, 'existing-project');

    const current = await fetch(url + '/api/workspace', {
      method: 'POST',
      headers,
      body: JSON.stringify({ expectedRevision: 4, data: { projects: [{ id: 'new', name: 'Accepted' }] } }),
    });
    const currentData = await current.json();
    assert.equal(current.status, 200);
    assert.equal(currentData.revision, 5);
    assert.equal(revision, 5);

    const replay = await fetch(url + '/api/workspace', {
      method: 'POST',
      headers,
      body: JSON.stringify({ expectedRevision: 4, data: { projects: [] } }),
    });
    assert.equal(replay.status, 409);
    assert.equal(revision, 5);
    assert.equal(storedData.projects[0].id, 'new');

    const concurrentWrites = await Promise.all([
      fetch(url + '/api/workspace', {
        method: 'POST',
        headers,
        body: JSON.stringify({ expectedRevision: 5, data: { projects: [{ id: 'concurrent-a', name: 'Client A' }] } }),
      }),
      fetch(url + '/api/workspace', {
        method: 'POST',
        headers,
        body: JSON.stringify({ expectedRevision: 5, data: { projects: [{ id: 'concurrent-b', name: 'Client B' }] } }),
      }),
    ]);
    assert.deepEqual(concurrentWrites.map(response => response.status).sort(), [200, 409]);
    assert.equal(revision, 6);
    assert.ok(['concurrent-a', 'concurrent-b'].includes(storedData.projects[0].id));
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    if (supabaseMock.listening) await new Promise(resolve => supabaseMock.close(resolve));
  }
});


test('workspace schema prevents authenticated direct writes around revision checks', async () => {
  const schema = await readFile(new URL('./supabase/schema.sql', import.meta.url), 'utf8');
  assert.ok(schema.includes('grant select on public.gojo_workspaces to authenticated;'));
  assert.ok(schema.includes('grant select, insert, update on public.gojo_workspaces to service_role;'));
  assert.ok(schema.includes('drop policy if exists "Owners can insert their GOJO workspace"'));
  assert.ok(schema.includes('drop policy if exists "Owners can update their GOJO workspace"'));
  const workspaceGrants = schema.split('\n').filter(line => line.trim().startsWith('grant ') && line.includes('public.gojo_workspaces'));
  assert.ok(!workspaceGrants.some(line => line.includes('to authenticated') && (line.includes('insert') || line.includes('update'))));
  assert.ok(schema.includes('grant execute on function public.gojo_save_workspace(uuid, jsonb, bigint) to service_role;'));
  assert.ok(schema.includes('revoke all on function public.gojo_save_workspace(uuid, jsonb, bigint) from public, anon, authenticated;'));
  assert.ok(schema.includes(`security invoker
set search_path = ''`));
  assert.ok(!schema.includes('security definer'));
});

test('discovery rejects restricted business categories before external research', async () => {
  unsupportedOpportunityNext = true;
  const response = await fetch(baseUrl + '/api/discover', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ context: 'Prepare safe zero-capital business ideas.' }),
  });
  const data = await response.json();
  assert.equal(response.status, 422);
  assert.match(data.error, /outside the supported business categories/i);
});

test('discovery attaches bounded HTTPS source metadata from the configured search provider', async () => {
  const searchPort = await freePort();
  const backendPort = await freePort();
  const searchRequests = [];
  const searchMock = http.createServer(async (req, res) => {
    searchRequests.push({ url: req.url, token: req.headers['x-subscription-token'] });
    const query = new URL(req.url, 'http://localhost').searchParams.get('q') || '';
    res.writeHead(200, { 'content-type': 'application/json' });
    if (query.includes('service 2')) {
      res.end(JSON.stringify({ web: { results: [{ title: 'Oversized response', url: 'https://research.example.org/large', description: 'x'.repeat(310_000) }] } }));
      return;
    }
    res.end(JSON.stringify({ web: { results: [
      {
        title: 'Local service market overview',
        url: 'https://research.example.org/market-overview',
        description: 'Public market context for small service providers.',
        page_age: '2 weeks ago',
      },
      { title: 'Insecure source must be ignored', url: 'http://insecure.example.org/page', description: 'Not HTTPS.' },
      { title: 'Credential URL must be ignored', url: 'https://user:pass@research.example.org/private', description: 'Contains URL credentials.' },
    ] } }));
  });
  await new Promise(resolve => searchMock.listen(searchPort, '127.0.0.1', resolve));
  const child = spawn(process.execPath, ['backend/server.mjs'], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(backendPort),
      HOST: '127.0.0.1',
      GOJO_ACCESS_TOKEN: TOKEN,
      AI_API_KEY: 'test-provider-key',
      AI_MODEL: 'test-model',
      AI_BASE_URL: 'http://127.0.0.1:' + provider.address().port + '/v1',
      BRAVE_API_KEY: 'test-brave-key',
      BRAVE_TEST_ENDPOINT: 'http://127.0.0.1:' + searchPort + '/search',
    },
    stdio: 'ignore',
  });
  const url = 'http://127.0.0.1:' + backendPort;
  try {
    await waitForHealth(url, child);
    const response = await fetch(url + '/api/discover', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + TOKEN },
      body: JSON.stringify({ context: 'Qatar; zero startup capital; online first' }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.discovery.researchStatus, 'partial');
    assert.equal(data.discovery.opportunities.length, 3);
    const withSources = data.discovery.opportunities.filter(opportunity => opportunity.research.status === 'sources_found');
    const unavailable = data.discovery.opportunities.filter(opportunity => opportunity.research.status === 'unavailable');
    assert.equal(withSources.length, 2);
    assert.equal(unavailable.length, 1);
    for (const opportunity of withSources) {
      assert.equal(opportunity.research.provider, 'Brave Search');
      assert.equal(opportunity.research.sources.length, 1);
      assert.equal(opportunity.research.sources[0].publisher, 'research.example.org');
      assert.equal(opportunity.research.sources[0].url, 'https://research.example.org/market-overview');
      assert.equal(opportunity.research.sources[0].excerpt, 'Public market context for small service providers.');
      assert.ok(Number.isFinite(Date.parse(opportunity.research.retrievedAt)));
    }
    assert.equal(unavailable[0].research.sources.length, 0);
    assert.match(unavailable[0].research.note, /unverified hypothesis/i);
    assert.equal(searchRequests.length, 3);
    assert.ok(searchRequests.every(item => item.token === 'test-brave-key'));
    assert.ok(searchRequests.every(item => new URL(item.url, 'http://localhost').searchParams.get('country') === 'QA'));
    assert.ok(!JSON.stringify(data).includes('test-brave-key'));
    assert.ok(!JSON.stringify(data).includes(TOKEN));
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    if (searchMock.listening) await new Promise(resolve => searchMock.close(resolve));
  }
});

test('workspace note merge preserves local and cloud tombstones without resurrecting deleted notes', () => {
  const local = [{ id: 'keep', title: 'Local note' }, { id: 'deleted-local', title: 'Remove me' }];
  const remote = [{ id: 'keep', title: 'Cloud note' }, { id: 'deleted-local', title: 'Old cloud copy' }, { id: 'remote-only', title: 'Remote note' }];
  const deleted = ['deleted-local', 'deleted-remote'];
  const merged = mergeNotes(local, remote, deleted);
  assert.deepEqual(merged, [{ id: 'keep', title: 'Local note' }, { id: 'remote-only', title: 'Remote note' }]);
});

test('workspace note deletion conflicts are detected in both delete-versus-edit directions', () => {
  const localNotes = [{ id: 'local-edit', title: 'Edited locally' }];
  const remoteNotes = [{ id: 'local-edit', title: 'Old cloud copy' }, { id: 'remote-delete', title: 'Edited locally' }];
  assert.equal(hasDeleteEditConflict(localNotes, ['remote-delete'], remoteNotes, []), true);
  assert.equal(hasDeleteEditConflict(localNotes, [], remoteNotes, ['local-edit']), true);
  assert.equal(hasDeleteEditConflict(localNotes, [], remoteNotes, []), false);
});

test('workspace deleted-note IDs are read defensively from older and malformed snapshots', () => {
  assert.deepEqual(getDeletedNoteIds({ deletedNoteIds: ['a', 2, 'b'] }), ['a', 'b']);
  assert.deepEqual(getDeletedNoteIds({}), []);
  assert.deepEqual(getDeletedNoteIds(null), []);
});

test('briefing endpoint requires auth and scopes by business', async () => {
  const denied = await fetch(baseUrl + '/api/briefing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspace: {} }) });
  assert.equal(denied.status, 401);
  const response = await fetch(baseUrl + '/api/briefing', {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      businessId: 'orvanta',
      workspace: {
        financeEntries: [
          { id: 'f1', amount: 10000, kind: 'Income', category: 'Sales', businessId: 'orvanta', createdAt: '2026-12-01T00:00:00.000Z' },
          { id: 'f2', amount: 500, kind: 'Income', category: 'Sales', createdAt: '2026-12-01T00:00:00.000Z' },
        ],
        moduleRecords: { businesses: [{ id: 'orvanta', name: 'Orvanta' }] },
      },
    }),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.briefing.businessId, 'orvanta');
  assert.equal(data.briefing.finance.summary.income, 10000);
  assert.equal(data.briefing.claims.metaWhatsApp, 'skipped_by_owner');
});

