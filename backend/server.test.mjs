import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';

const TOKEN = 'test-gojo-token';
let backend;
let provider;
let baseUrl;
let lastSystemPrompt = '';
let lastUserPrompt = '';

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
    const system = payload.messages?.[0]?.content || '';
    lastSystemPrompt = system;
    lastUserPrompt = payload.messages?.at(-1)?.content || '';
    let content;
    if (system.includes('opportunity discovery')) {
      content = JSON.stringify({ recommendedIndex: 1, recommendationReason: 'Low-cost sample-based validation.', keyUnknowns: ['Willingness to pay', 'Customer acquisition cost'], opportunities: [
        { title: 'Digital menu setup', audience: 'Small independent cafes', problem: 'Menus are hard to update online', idea: 'Create simple mobile-friendly digital menus', startupCost: 'Zero upfront cost if using free hosting', firstTest: 'Ask three cafe owners to review a sample', risk: 'Willingness to pay is unverified', revenueModel: 'One-time setup fee', pricingAssumption: 'Hypothetical starter price only', monthlyCostAssumption: 'Free tier assumed', timeToFirstSale: 'Uncertain; depends on outreach', difficulty: 'Medium', confidence: 'Low' },
        { title: 'Product photo assistance', audience: 'Small online sellers', problem: 'Product listings lack clear photos', idea: 'Offer basic product photo editing using free tools', startupCost: 'Zero upfront cost using existing phone and free tools', firstTest: 'Prepare one sample and request feedback', risk: 'Quality and demand need validation', revenueModel: 'Per product batch', pricingAssumption: 'Hypothetical price to test', monthlyCostAssumption: 'No fixed costs assumed', timeToFirstSale: 'Uncertain; depends on sample feedback', difficulty: 'Low', confidence: 'Low' },
        { title: 'CV formatting service', audience: 'Job seekers', problem: 'CVs are difficult to read', idea: 'Offer clear CV formatting and proofreading', startupCost: 'Zero upfront cost with free document tools', firstTest: 'Create a sample template and test with volunteers', risk: 'Competition and local requirements need checking', revenueModel: 'Per document service', pricingAssumption: 'Hypothetical price to test', monthlyCostAssumption: 'Free tools assumed', timeToFirstSale: 'Uncertain; depends on referrals', difficulty: 'Low', confidence: 'Low' }
      ] });
    } else if (system.includes('execution engine')) {
      content = JSON.stringify({ summary: 'Execution test passed.', agentResults: [{ agent: 'Research Agent', title: 'Market notes', deliverable: 'Draft research notes.', nextTasks: ['Verify sources'], needsExternalVerification: ['Current market size'] }], approvalRequired: ['Approve any publication.'] });
    } else if (system.includes('CEO planning agent')) {
      content = JSON.stringify({ summary: 'Plan test passed.', firstStep: 'Validate the idea.', workstreams: [{ agent: 'Research Agent', title: 'Research demand', objective: 'Assess customer demand.', tasks: ['Identify audience', 'Compare alternatives'] }], risks: ['Assumptions need validation.'], approvalRequired: ['Approve publishing.'] });
    } else {
      content = 'GOJO chat test reply.';
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => provider.listen(providerPort, '127.0.0.1', resolve));
  const backendPortValue = String(backendPort);
  const providerUrl = `http://127.0.0.1:${providerPort}/v1`;
  baseUrl = `http://127.0.0.1:${backendPort}`;
  backend = spawn(process.execPath, ['backend/server.mjs'], {
    env: { ...process.env, PORT: backendPortValue, HOST: '127.0.0.1', GOJO_ACCESS_TOKEN: TOKEN, AI_API_KEY: 'test-provider-key', AI_MODEL: 'test-model', AI_BASE_URL: providerUrl },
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
  assert.equal(data.aiConfigured, true);
  assert.equal(data.authenticationConfigured, true);
  assert.equal(JSON.stringify(data).includes(TOKEN), false);
});

test('AI endpoints reject requests without a valid bearer token', async () => {
  const response = await fetch(baseUrl + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Hello' }),
  });
  assert.equal(response.status, 401);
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
  assert.match(lastSystemPrompt, /proportionate to the user.s legal eligibility/i);
  assert.match(lastSystemPrompt, /Never help bypass age limits/i);
  assert.match(lastSystemPrompt, /without appropriate parent or guardian involvement/i);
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


test('discovery endpoint returns a validated zero-capital-first shortlist', async () => {
  const response = await fetch(baseUrl + '/api/discover', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ goal: 'Find three zero-capital food business opportunities for Kenya, focused on healthy lunch delivery.' }),
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.opportunities.length, 3);
  assert.equal(data.opportunities[0].title, 'Digital menu setup');
  assert.ok(data.opportunities[0].firstTest);
  assert.equal(data.recommendedIndex, 1);
  assert.ok(data.recommendationReason);
  assert.ok(data.keyUnknowns.length >= 2);
  assert.ok(data.opportunities[0].revenueModel);
  assert.match(lastSystemPrompt, /owner's supplied business direction and target market/i);
  assert.match(lastUserPrompt, /food business opportunities for Kenya/i);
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
