import http from 'node:http';
import { buildBriefing } from '../src/briefing.mjs';
import { braveConfigured } from './brave.mjs';
import { searchResearch, researchMode } from './free-search.mjs';
import { paymentConfigStatus, extraPaymentStatus } from './payments.mjs';
import { opportunityQuery, rankOpportunities, autonomousQueries } from '../src/brave-research.mjs';
import { validateJobRequest, DRAFT_JOB_TYPES } from './job-drafts.mjs';
import { LAUNCH_JOB_TYPES } from './launch-draft.mjs';
import { CEO_JOB_TYPES } from './ceo-loop.mjs';
import { timingSafeEqual } from 'node:crypto';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ACCESS_TOKEN = process.env.GOJO_ACCESS_TOKEN || '';
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_PROVIDER = (process.env.AI_PROVIDER || 'openai').trim().toLowerCase();
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || (AI_PROVIDER === 'openai' ? AI_API_KEY : '');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || (AI_PROVIDER === 'gemini' ? AI_API_KEY : '');
const PRIMARY_AI_API_KEY = AI_PROVIDER === 'gemini' ? GEMINI_API_KEY : AI_PROVIDER === 'openai' ? OPENAI_API_KEY : '';
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const GEMINI_BASE_URL = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
const AI_MODEL = process.env.AI_MODEL || '';
const AI_FALLBACK_MODEL = process.env.AI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
// Names/codes only in health: never values. Catches owner paste errors
// (spaces, swapped/identical keys, dashboard URL instead of project URL).
function supabaseConfigIssues() {
  const issues = [];
  if (!SUPABASE_URL) issues.push('SUPABASE_URL_missing');
  else {
    try {
      const u = new URL(SUPABASE_URL);
      const local = ['127.0.0.1', 'localhost'].includes(u.hostname);
      if (!(u.protocol === 'https:' || (local && u.protocol === 'http:')) || u.username || u.password || (u.pathname !== '/' && u.pathname !== '')) issues.push('SUPABASE_URL_invalid');
    } catch { issues.push('SUPABASE_URL_invalid'); }
  }
  if (!SUPABASE_ANON_KEY) issues.push('SUPABASE_ANON_KEY_missing');
  if (!SUPABASE_SERVICE_ROLE_KEY) issues.push('SUPABASE_SERVICE_ROLE_KEY_missing');
  if (SUPABASE_ANON_KEY && SUPABASE_ANON_KEY === SUPABASE_SERVICE_ROLE_KEY) issues.push('SUPABASE_keys_identical');
  return issues;
}
const SUPABASE_CONFIG_ISSUES = supabaseConfigIssues();
const CLOUD_CONFIGURED = SUPABASE_CONFIG_ISSUES.length === 0;
const APPROVAL_SIGNING_SECRET = (process.env.APPROVAL_SIGNING_SECRET || '').trim();
// Live research: Brave first when BRAVE_API_KEY exists (Render env);
// otherwise free GDELT/Wikimedia fallback (no card, no key, weak evidence).
const BRAVE_CONFIGURED = braveConfigured();
const RESEARCH_MODE = researchMode();
// Names/booleans only, never payment values.
const paymentsStatus = () => {
  const core = paymentConfigStatus(process.env);
  const extra = extraPaymentStatus(process.env);
  return {
    googlePayTestReady: core.googlePayTestReady,
    googlePayProductionReady: core.googlePayProductionReady,
    mpesaManualReady: core.mpesaManualReady,
    paypalReady: extra.paypalReady,
    bankReady: extra.bankReady,
    vars: { ...core.vars, ...extra.vars },
  };
};

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const requestCounts = new Map();
const WINDOW_MS = 60_000;
const MAX_TRACKED_CLIENTS = 5_000;
const MAX_CONCURRENT_AI_REQUESTS = 4;
let activeAiRequests = 0;
const MAX_REQUESTS = 30;
const MAX_BODY = 24 * 1024;
const MAX_WORKSPACE_BODY = 1_100_000;

const UNSUPPORTED_BUSINESS_TERMS = [
  'gambling', 'wagering', 'betting', 'casino', 'lottery',
  'firearm', 'weapon', 'gun', 'ammunition', 'ammo', 'pistol', 'rifle', 'shotgun', 'knife', 'sword', 'explosive', 'taser', 'pepper spray', 'mace',
  'narcotic', 'intoxicant', 'intoxicating', 'intoxication', 'alcohol', 'liquor', 'beer', 'wine',
  'tobacco', 'nicotine', 'vape', 'cigarette',
  'cannabis', 'marijuana', 'thc', 'cbd', 'controlled substance', 'prescription drug',
  'poison', 'pesticide', 'spyware', 'malware',
  'adult content', 'adult entertainment', 'pornographic', 'escort', 'prostitution', 'dangerous stunt', 'dangerous challenge', 'self-harm',
];

function isSupportedBusinessOpportunity(opportunity) {
  const fields = [
    opportunity?.title, opportunity?.audience, opportunity?.problem, opportunity?.idea,
    opportunity?.startupCost, opportunity?.zeroCapitalPath,
    ...(Array.isArray(opportunity?.validationSteps) ? opportunity.validationSteps : []),
    ...(Array.isArray(opportunity?.risks) ? opportunity.risks : []),
    ...(Array.isArray(opportunity?.evidenceNeeded) ? opportunity.evidenceNeeded : []),
  ];
  const text = fields.filter(value => typeof value === 'string').join(' ').toLowerCase();
  return !UNSUPPORTED_BUSINESS_TERMS.some(term => text.includes(term));
}

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

function send(res, status, data, origin = '') {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...SECURITY_HEADERS,
    ...(origin ? { 'access-control-allow-origin': origin, 'vary': 'Origin' } : {}),
  });
  res.end(JSON.stringify(data));
}

function getClientIp(req) {
  return req.socket.remoteAddress || 'unknown';
}

function rateAllowed(ip) {
  const now = Date.now();
  const current = requestCounts.get(ip);
  if (!current || now - current.startedAt > WINDOW_MS) {
    if (requestCounts.size >= MAX_TRACKED_CLIENTS) {
      for (const [key, entry] of requestCounts) {
        if (now - entry.startedAt > WINDOW_MS) requestCounts.delete(key);
      }
      if (requestCounts.size >= MAX_TRACKED_CLIENTS) return false;
    }
    requestCounts.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  current.count += 1;
  return current.count <= MAX_REQUESTS;
}

const RETRYABLE_AI_STATUSES = new Set([429, 500, 502, 503, 504]);
const configuredAiTimeout = Number(process.env.AI_REQUEST_TIMEOUT_MS);
const AI_REQUEST_TIMEOUT_MS = Number.isFinite(configuredAiTimeout) && configuredAiTimeout > 0 ? Math.max(1_000, configuredAiTimeout) : 18_000;

function extractJsonObject(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Empty structured response.');
  const text = raw.trim().replace(/^\uFEFF/, '');
  const unfenced = text.replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '').trim();
  try { return JSON.parse(unfenced); } catch {}
  const first = unfenced.indexOf('{');
  const last = unfenced.lastIndexOf('}');
  if (first < 0 || last <= first) throw new Error('No JSON object found in AI response.');
  return JSON.parse(unfenced.slice(first, last + 1));
}

function isTimeoutError(error) {
  return Boolean(error && (error.name === 'TimeoutError' || error.name === 'AbortError'));
}

function isTransientAiError(error) {
  return isTimeoutError(error) || error instanceof TypeError;
}

async function readBoundedResponse(response, maxBytes) {
  if (!response.body) return '';
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of response.body) {
    const buffer = Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > maxBytes) {
      try { await response.body.cancel(); } catch {}
      throw new Error('Research response exceeded the allowed size.');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, totalBytes).toString('utf8');
}

const searchMarketEvidence = (query, country = 'ALL') => searchResearch(query, { country });

async function fetchWithRetry(makeRequest, attempts = 2) {
  let lastResponse;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      lastResponse = await makeRequest();
      if (!RETRYABLE_AI_STATUSES.has(lastResponse.status) || attempt === attempts - 1) return lastResponse;
      const delayMs = 800;
      console.warn(`AI provider temporary error ${lastResponse.status}; retrying in ${delayMs}ms (attempt ${attempt + 2}/${attempts}).`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    } catch (error) {
      if (attempt === attempts - 1) throw error;
      const delayMs = 800;
      console.warn(`AI provider request failed${isTimeoutError(error) ? ' by timeout' : ' due to a network error'}; retrying in ${delayMs}ms (attempt ${attempt + 2}/${attempts}).`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
  return lastResponse;
}

async function readJson(req, maxBytes = MAX_BODY) {
  const declaredLength = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error('Request body too large.');
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > maxBytes) throw new Error('Request body too large.');
  }
  return raw ? JSON.parse(raw) : {};
}

function authorized(req) {
  if (!ACCESS_TOKEN) return false;
  const header = req.headers.authorization || '';
  const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
  const suppliedBytes = Buffer.from(supplied, 'utf8');
  const expectedBytes = Buffer.from(ACCESS_TOKEN, 'utf8');
  if (suppliedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(suppliedBytes, expectedBytes);
}

async function supabaseAuthUser(accessToken) {
  if (!CLOUD_CONFIGURED) {
    throw new Error('Cloud workspace is not configured on the server.');
  }
  const response = await fetch(SUPABASE_URL + '/auth/v1/user', {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: 'Bearer ' + accessToken },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && typeof user.id === 'string' ? user : null;
}

async function readWorkspace(userId) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/gojo_workspaces?user_id=eq.' + encodeURIComponent(userId) + '&select=data,updated_at,revision&limit=1', {
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Cloud workspace read failed with HTTP ' + response.status);
  const rows = await response.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function readAgentRuns(userId) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/gojo_agent_runs?user_id=eq.' + encodeURIComponent(userId) + '&select=id,client_run_id,goal,summary,agent_results,approval_required,created_at&order=created_at.desc&limit=20', {
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Cloud agent history read failed with HTTP ' + response.status);
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

async function writeAgentRun(userId, run) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/gojo_agent_runs?on_conflict=user_id,client_run_id', {
    method: 'POST',
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY,
      'content-type': 'application/json',
      prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify({
      user_id: userId,
      client_run_id: run.clientRunId,
      goal: run.goal,
      summary: run.summary,
      agent_results: run.agentResults,
      approval_required: run.approvalRequired,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Cloud agent history save failed with HTTP ' + response.status);
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

// Batch B: owner-scoped internal draft jobs. Enqueue + list only; the free
// GitHub Actions worker executes them. External job kinds can never be
// created through this API.
async function readJobs(userId) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/gojo_worker_jobs?user_id=eq.' + encodeURIComponent(userId) + '&select=id,type,kind,business_id,status,attempts,max_attempts,run_at,result,last_error,created_at,finished_at&order=created_at.desc&limit=20', {
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Worker jobs read failed with HTTP ' + response.status);
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

async function writeJob(userId, job) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/gojo_worker_jobs', {
    method: 'POST',
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY,
      'content-type': 'application/json',
      prefer: 'return=representation',
    },
    body: JSON.stringify({
      user_id: userId,
      business_id: job.businessId,
      type: job.type,
      kind: 'internal',
      payload: job.payload,
      idempotency_key: job.idempotencyKey,
      ...(job.runAt ? { run_at: job.runAt } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 409) {
    const error = new Error('A job with that idempotency key already exists.');
    error.status = 409;
    throw error;
  }
  if (!response.ok) throw new Error('Worker job queue failed with HTTP ' + response.status);
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function writeWorkspace(userId, data, expectedRevision) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/gojo_save_workspace', {
    method: 'POST',
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_user_id: userId, p_data: data, p_expected_revision: expectedRevision }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Cloud workspace save failed with HTTP ' + response.status);
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function supabaseAccountRequest(path, payload) {
  if (!CLOUD_CONFIGURED) {
    throw new Error('Cloud accounts are not configured on the server.');
  }
  const response = await fetch(SUPABASE_URL + path, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data.msg === 'string' ? data.msg : typeof data.message === 'string' ? data.message : typeof data.error_description === 'string' ? data.error_description : 'Account request failed.';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (origin && !allowedOrigins.includes(origin)) {
    return send(res, 403, { error: 'Origin not allowed.' });
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      ...SECURITY_HEADERS,
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization, x-gojo-user-token',
      ...(origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
    });
    return res.end();
  }

  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, {
      ok: true,
      service: 'satoro-gojo-backend',
      commit: process.env.RENDER_GIT_COMMIT || null,
      aiConfigured: Boolean(PRIMARY_AI_API_KEY && AI_MODEL && ['openai', 'gemini'].includes(AI_PROVIDER)),
      aiProvider: ['openai', 'gemini'].includes(AI_PROVIDER) ? AI_PROVIDER : 'unsupported',
      aiModel: AI_MODEL || null,
      authenticationConfigured: Boolean(ACCESS_TOKEN),
      cloudConfigured: CLOUD_CONFIGURED,
      cloudConfigIssues: SUPABASE_CONFIG_ISSUES,
      approvalSigningConfigured: APPROVAL_SIGNING_SECRET.length >= 32,
      braveConfigured: BRAVE_CONFIGURED,
      researchMode: RESEARCH_MODE,
      freeFallbackAvailable: true,
      workerDraftJobTypes: [...DRAFT_JOB_TYPES, ...CEO_JOB_TYPES, ...LAUNCH_JOB_TYPES, 'discovery', 'heartbeat'], workerCeoJobTypes: [...CEO_JOB_TYPES], workerLaunchJobTypes: [...LAUNCH_JOB_TYPES],
      paymentsConfigured: paymentsStatus(),
    }, origin);
  }

  if (!((req.method === 'GET' && ['/api/status', '/api/workspace', '/api/runs', '/api/jobs'].includes(url.pathname)) || (req.method === 'POST' && ['/api/chat', '/api/plan', '/api/execute', '/api/discover', '/api/briefing', '/api/account/signup', '/api/account/login', '/api/account/refresh', '/api/ai/test', '/api/workspace', '/api/runs', '/api/jobs'].includes(url.pathname)))) {
    return send(res, 404, { error: 'Route not found.' }, origin);
  }
  if (!rateAllowed(getClientIp(req))) {
    return send(res, 429, { error: 'Too many requests. Try again shortly.' }, origin);
  }
  if (!authorized(req)) {
    return send(res, 401, { error: 'Backend access is not configured or the access token is invalid.' }, origin);
  }
  if (req.method === 'GET' && url.pathname === '/api/status') {
    return send(res, 200, { ok: true, authenticated: true, aiConfigured: Boolean(PRIMARY_AI_API_KEY && AI_MODEL && ['openai', 'gemini'].includes(AI_PROVIDER)), aiProvider: ['openai', 'gemini'].includes(AI_PROVIDER) ? AI_PROVIDER : 'unsupported', aiModel: AI_MODEL || null, cloudConfigured: CLOUD_CONFIGURED, cloudConfigIssues: SUPABASE_CONFIG_ISSUES, approvalSigningConfigured: APPROVAL_SIGNING_SECRET.length >= 32, braveConfigured: BRAVE_CONFIGURED, researchMode: RESEARCH_MODE, freeFallbackAvailable: true, workerDraftJobTypes: [...DRAFT_JOB_TYPES, ...CEO_JOB_TYPES, ...LAUNCH_JOB_TYPES, 'discovery', 'heartbeat'], workerCeoJobTypes: [...CEO_JOB_TYPES], workerLaunchJobTypes: [...LAUNCH_JOB_TYPES], paymentsConfigured: paymentsStatus() }, origin);
  }
  if (req.method === 'POST' && url.pathname === '/api/ai/test') {
    if (!PRIMARY_AI_API_KEY || !AI_MODEL || !['openai', 'gemini'].includes(AI_PROVIDER)) {
      return send(res, 503, { ok: false, error: 'Configure a supported AI provider, API key and model on the backend first.' }, origin);
    }
    try {
      let upstream;
      let reply = '';
      if (AI_PROVIDER === 'openai') {
        upstream = await fetchWithRetry(() => fetch(AI_BASE_URL + '/chat/completions', {
          method: 'POST',
          headers: { authorization: 'Bearer ' + OPENAI_API_KEY, 'content-type': 'application/json' },
          body: JSON.stringify({ model: AI_MODEL, messages: [{ role: 'user', content: 'Reply with exactly: GOJO AI connection verified.' }], max_tokens: 30, temperature: 0 }),
          signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
        }), 2);
        const data = await upstream.json().catch(() => ({}));
        reply = data?.choices?.[0]?.message?.content || '';
        if (!upstream.ok) {
          const message = data?.error?.message || 'OpenAI request failed.';
          return send(res, 502, { ok: false, error: 'AI provider test failed.', providerStatus: upstream.status, providerError: { message: String(message).slice(0, 300) } }, origin);
        }
      } else {
        upstream = await fetchWithRetry(() => fetch(GEMINI_BASE_URL + '/models/' + encodeURIComponent(AI_MODEL) + ':generateContent', {
          method: 'POST',
          headers: { 'x-goog-api-key': GEMINI_API_KEY, 'content-type': 'application/json' },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: GOJO AI connection verified.' }] }], generationConfig: { maxOutputTokens: 30, temperature: 0 } }),
          signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
        }), 2);
        const data = await upstream.json().catch(() => ({}));
        reply = data?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
        if (!upstream.ok) {
          const message = data?.error?.message || 'Gemini request failed.';
          return send(res, 502, { ok: false, error: 'AI provider test failed.', providerStatus: upstream.status, providerError: { message: String(message).slice(0, 300) } }, origin);
        }
      }
      if (!String(reply).trim()) return send(res, 502, { ok: false, error: 'Provider accepted the request but returned no text.' }, origin);
      return send(res, 200, { ok: true, provider: AI_PROVIDER, model: AI_MODEL, message: 'Live AI provider test succeeded.' }, origin);
    } catch (error) {
      const timeout = isTimeoutError(error);
      return send(res, timeout ? 504 : 502, { ok: false, error: timeout ? 'AI provider test timed out.' : 'AI provider test could not be completed.' }, origin);
    }
  }
  if (req.method === 'POST' && ['/api/account/signup', '/api/account/login'].includes(url.pathname)) {
    try {
      const body = await readJson(req);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Enter a valid email address.' }, origin);
      if (password.length < 8 || password.length > 128) return send(res, 400, { error: 'Password must be 8–128 characters.' }, origin);
      const signup = url.pathname.endsWith('/signup');
      const data = await supabaseAccountRequest(signup ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', { email, password });
      if (!data.access_token) return send(res, 202, { needsEmailConfirmation: true, message: 'Check your email to confirm your account, then sign in.' }, origin);
      return send(res, 200, { accessToken: data.access_token, refreshToken: data.refresh_token || null, expiresAt: data.expires_at || null, user: data.user ? { id: data.user.id, email: data.user.email } : null }, origin);
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 503;
      return send(res, status, { error: error instanceof Error ? error.message.slice(0, 240) : 'Account request failed.' }, origin);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/account/refresh') {
    try {
      const body = await readJson(req);
      const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken : '';
      if (!refreshToken || refreshToken.length > 4096) return send(res, 400, { error: 'A valid refresh token is required.' }, origin);
      const data = await supabaseAccountRequest('/auth/v1/token?grant_type=refresh_token', { refresh_token: refreshToken });
      if (!data.access_token) return send(res, 401, { error: 'Cloud account session could not be refreshed. Sign in again.' }, origin);
      return send(res, 200, { accessToken: data.access_token, refreshToken: data.refresh_token || refreshToken, expiresAt: data.expires_at || null }, origin);
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 503;
      return send(res, status, { error: error instanceof Error ? error.message.slice(0, 240) : 'Account refresh failed.' }, origin);
    }
  }
  if (url.pathname === '/api/workspace') {
    const userHeader = req.headers['x-gojo-user-token'];
    const accessToken = typeof userHeader === 'string' ? userHeader : '';
    if (!accessToken) return send(res, 401, { error: 'Sign in to your SATORO GOJO account first.' }, origin);
    try {
      const user = await supabaseAuthUser(accessToken);
      if (!user) return send(res, 401, { error: 'Your cloud account session is invalid or expired. Sign in again.' }, origin);
      if (req.method === 'GET') {
        const record = await readWorkspace(user.id);
        return send(res, 200, { data: record?.data || null, updatedAt: record?.updated_at || null, revision: Number(record?.revision || 0) }, origin);
      }
      const body = await readJson(req, MAX_WORKSPACE_BODY);
      if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data) || Buffer.byteLength(JSON.stringify(body.data)) > 1_000_000) {
        return send(res, 400, { error: 'Workspace data must be a JSON object no larger than 1 MB.' }, origin);
      }
      const expectedRevision = body.expectedRevision;
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        return send(res, 400, { error: 'A valid workspace revision is required.' }, origin);
      }
      const record = await writeWorkspace(user.id, body.data, expectedRevision);
      if (!record) {
        return send(res, 409, { error: 'Workspace revision conflict. Reload the latest cloud copy before saving again.', conflict: true }, origin);
      }
      return send(res, 200, { saved: true, updatedAt: record.updated_at, revision: Number(record.revision) }, origin);
    } catch (error) {
      return send(res, 503, { error: error instanceof Error ? error.message.slice(0, 240) : 'Cloud workspace request failed.' }, origin);
    }
  }
  if (url.pathname === '/api/runs') {
    const userHeader = req.headers['x-gojo-user-token'];
    const accessToken = typeof userHeader === 'string' ? userHeader : '';
    if (!accessToken) return send(res, 401, { error: 'Sign in to your SATORO GOJO account first.' }, origin);
    try {
      const user = await supabaseAuthUser(accessToken);
      if (!user) return send(res, 401, { error: 'Your cloud account session is invalid or expired. Sign in again.' }, origin);
      if (req.method === 'GET') {
        const runs = await readAgentRuns(user.id);
        return send(res, 200, { runs }, origin);
      }
      const body = await readJson(req, 48 * 1024);
      const goal = typeof body.goal === 'string' ? body.goal.trim() : '';
      const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
      const agentResults = body.agentResults;
      const clientRunId = typeof body.clientRunId === 'string' ? body.clientRunId.trim() : '';
      const approvalRequired = Array.isArray(body.approvalRequired) ? body.approvalRequired.filter(x => typeof x === 'string').slice(0, 8).map(x => x.slice(0, 300)) : [];
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(clientRunId) || !goal || goal.length > 8000 || !summary || summary.length > 4000 || !Array.isArray(agentResults) || agentResults.length < 1 || agentResults.length > 5) {
        return send(res, 400, { error: 'A valid run ID, goal, summary and 1–5 specialist results are required.' }, origin);
      }
      const safeResults = agentResults.filter(x => x && typeof x.agent === 'string' && typeof x.title === 'string' && typeof x.deliverable === 'string').slice(0, 5).map(x => ({
        agent: x.agent.slice(0, 80),
        title: x.title.slice(0, 140),
        deliverable: x.deliverable.slice(0, 7000),
        nextTasks: Array.isArray(x.nextTasks) ? x.nextTasks.filter(t => typeof t === 'string').slice(0, 5).map(t => t.slice(0, 240)) : [],
        needsExternalVerification: Array.isArray(x.needsExternalVerification) ? x.needsExternalVerification.filter(t => typeof t === 'string').slice(0, 5).map(t => t.slice(0, 240)) : [],
      }));
      if (!safeResults.length || Buffer.byteLength(JSON.stringify(safeResults)) > 40_000) {
        return send(res, 400, { error: 'Specialist results are empty or too large to save.' }, origin);
      }
      const saved = await writeAgentRun(user.id, { clientRunId, goal, summary, agentResults: safeResults, approvalRequired });
      return send(res, 201, { saved: Boolean(saved), run: saved }, origin);
    } catch (error) {
      return send(res, 503, { error: error instanceof Error ? error.message.slice(0, 240) : 'Cloud agent history request failed.' }, origin);
    }
  }
  if (url.pathname === '/api/jobs') {
    const userHeader = req.headers['x-gojo-user-token'];
    const accessToken = typeof userHeader === 'string' ? userHeader : '';
    if (!accessToken) return send(res, 401, { error: 'Sign in to your SATORO GOJO account first.' }, origin);
    try {
      const user = await supabaseAuthUser(accessToken);
      if (!user) return send(res, 401, { error: 'Your cloud account session is invalid or expired. Sign in again.' }, origin);
      if (req.method === 'GET') {
        const jobs = await readJobs(user.id);
        return send(res, 200, { jobs }, origin);
      }
      const body = await readJson(req, 256 * 1024);
      const validated = validateJobRequest(body);
      if (!validated.ok) return send(res, 400, { error: validated.error }, origin);
      const saved = await writeJob(user.id, validated);
      return send(res, 201, {
        queued: Boolean(saved),
        job: saved ? { id: saved.id, type: saved.type, kind: saved.kind, status: saved.status, runAt: saved.run_at } : null,
        note: 'Internal draft job queued. The free worker runs it; nothing is sent or published without owner approval.',
      }, origin);
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 503;
      return send(res, status, { error: error instanceof Error ? error.message.slice(0, 240) : 'Worker jobs request failed.' }, origin);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/briefing') {
    try {
      const body = await readJson(req, MAX_WORKSPACE_BODY);
      const workspace = body.workspace;
      if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
        return send(res, 400, { error: 'A workspace object is required.' }, origin);
      }
      const businessId = typeof body.businessId === 'string' ? body.businessId.slice(0, 80) : undefined;
      return send(res, 200, { ok: true, briefing: buildBriefing(workspace, { businessId }) }, origin);
    } catch (error) {
      return send(res, 400, { error: error instanceof Error ? error.message.slice(0, 240) : 'Briefing request failed.' }, origin);
    }
  }
  if (!PRIMARY_AI_API_KEY || !AI_MODEL) {
    return send(res, 503, { error: 'AI provider is not configured yet. Set AI_PROVIDER, its matching provider API key and AI_MODEL on the server.' }, origin);
  }
  if (activeAiRequests >= MAX_CONCURRENT_AI_REQUESTS) {
    return send(res, 429, { error: 'GOJO is handling several AI requests right now. Please retry shortly.' }, origin);
  }
  activeAiRequests += 1;

  try {
    const body = await readJson(req);
    const planning = url.pathname === '/api/plan';
    const executing = url.pathname === '/api/execute';
    const discovering = url.pathname === '/api/discover';
    const message = typeof (planning || executing ? body.goal : discovering ? body.context || `Autonomous discovery, no owner idea supplied. Research themes: ${autonomousQueries().join(' | ')}. Find practical zero-capital business opportunities.` : body.message) === 'string' ? String(planning || executing ? body.goal : discovering ? body.context || `Autonomous discovery, no owner idea supplied. Research themes: ${autonomousQueries().join(' | ')}. Find practical zero-capital business opportunities.` : body.message).trim() : '';
    if (!message || message.length > 8000) {
      return send(res, 400, { error: (planning || executing ? 'Goal' : 'Message') + ' must contain 1–8000 characters.' }, origin);
    }
    if (executing) {
      const allowedAgents = new Set(['Research Agent', 'Website Agent', 'Marketing Agent', 'Sales Agent', 'Finance Agent']);
      if (!Array.isArray(body.workstreams) || body.workstreams.length < 1 || body.workstreams.length > 5) {
        return send(res, 400, { error: 'Execution requires 1–5 specialist workstreams.' }, origin);
      }
      body.workstreams = body.workstreams.filter(w => w && allowedAgents.has(w.agent) && typeof w.title === 'string' && typeof w.objective === 'string' && Array.isArray(w.tasks)).slice(0, 5).map(w => ({ agent: w.agent, title: w.title.slice(0, 120), objective: w.objective.slice(0, 500), tasks: w.tasks.filter(t => typeof t === 'string').slice(0, 4).map(t => t.slice(0, 240)) }));
      if (!body.workstreams.length) return send(res, 400, { error: 'No valid specialist workstreams were supplied.' }, origin);
    }
    const history = !planning && !executing && Array.isArray(body.history) ? body.history.slice(-12) : [];
    const systemPrompt = discovering
      ? 'You are the SATORO GOJO opportunity discovery research analyst. Generate exactly three distinct, realistic business opportunities prioritizing zero upfront capital and free-to-start validation. Tailor to the supplied market/context, but do not claim live browsing or verified current demand. For each idea include title, audience, problem, offer, startupCost (plain text estimate; explicitly state when unknown), zeroCapitalPath, validationSteps (2-4), risks (1-3), and evidenceNeeded (1-3). Avoid regulated or age-restricted products/services, deceptive tactics, spam, guaranteed income and unrealistic claims. Clearly label assumptions and what needs external verification. Output ONLY valid JSON: {"summary":"string","opportunities":[{"title":"string","audience":"string","problem":"string","idea":"string","startupCost":"string","zeroCapitalPath":"string","validationSteps":["string"],"risks":["string"],"evidenceNeeded":["string"]}]}. Do not create projects or imply execution; owner must choose an option first.'
      : executing
      ? 'You are the SATORO GOJO AI workforce execution engine. The user has approved generating internal work products for a business goal. Produce concrete useful drafts and analyses for each supplied specialist workstream. Do not browse or claim to have verified live facts; clearly label assumptions and research questions that need real-world validation. Do not publish, send messages, contact people, access accounts, spend money, or change external systems. Output ONLY valid JSON, no markdown, with this shape: {"summary":"string","agentResults":[{"agent":"one of Research Agent, Website Agent, Marketing Agent, Sales Agent, Finance Agent","title":"string","deliverable":"substantial useful draft or analysis in plain text","nextTasks":["string"],"needsExternalVerification":["string"]}],"approvalRequired":["external action requiring owner approval"]}. Return one result per supplied workstream, concise but actionable. Never suggest deception, spam, or bypassing platform rules.'
      : planning
      ? 'You are the CEO planning agent for SATORO GOJO. Turn the owner goal into a realistic, low-cost plan. You coordinate exactly these specialist roles: Research Agent, Website Agent, Marketing Agent, Sales Agent, Finance Agent. Do not claim work has been executed. Output ONLY valid JSON, no markdown, with this shape: {"summary":"string","firstStep":"string","workstreams":[{"agent":"one of Research Agent, Website Agent, Marketing Agent, Sales Agent, Finance Agent","title":"string","objective":"string","tasks":["string"]}],"risks":["string"],"approvalRequired":["string"]}. Include 3-5 relevant workstreams, 2-4 actionable tasks per workstream, concise text, realistic free-first actions. Never suggest deception, spam, or bypassing platform rules. Any publishing, sending, account changes or spending must be listed under approvalRequired.'
      : 'You are GOJO, the CEO assistant inside SATORO GOJO. Help the owner create, evaluate and manage legitimate businesses. When the owner asks what business to start or asks GOJO to create a business, do not immediately choose one or create a project. First identify missing decision-critical context in one concise conversational turn: target country/market, available starting budget, skills or interests, available time, and preference for online or local operations. Ask only for details that are genuinely missing. Once enough context is available, present exactly three meaningfully different business options. For each option explain the customer, problem solved, simple offer, realistic startup requirements, how to test demand cheaply, main risks and what would make it suitable. Compare the options, state assumptions, recommend one with reasons, and ask the owner which option to develop. Never invent live market research, guaranteed income, customers or costs; label estimates and identify what needs verification. Do not treat an option as approved or create a project until the owner chooses it. For all other requests, help research, plan and manage business work. Never claim to have performed external actions. Prepare plans and drafts; ask for explicit approval before sending messages, spending money, publishing content, or changing external accounts.';
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string').map(item => ({ role: item.role, content: item.content.slice(0, 4000) })),
      { role: 'user', content: executing ? JSON.stringify({ goal: message, workstreams: Array.isArray(body.workstreams) ? body.workstreams.slice(0, 5) : [] }) : message },
    ];

    let upstream;
    let responseModel = AI_MODEL;
    if (AI_PROVIDER === 'gemini') {
      const geminiContents = messages.filter(item => item.role !== 'system').map(item => ({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.content }],
      }));
      const makeGeminiRequest = (model) => () => fetch(
        GEMINI_BASE_URL + '/models/' + encodeURIComponent(model) + ':generateContent',
        {
          method: 'POST',
          headers: {
            'x-goog-api-key': GEMINI_API_KEY,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: geminiContents,
            generationConfig: planning || executing || discovering ? { temperature: 0.2, responseMimeType: 'application/json' } : { temperature: 0.4 },
          }),
          signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
        },
      );
      let primaryFailed = false;
      try {
        upstream = await fetchWithRetry(makeGeminiRequest(AI_MODEL), 2);
      } catch (error) {
        if (!isTransientAiError(error)) throw error;
        primaryFailed = true;
        console.warn(`Primary Gemini model ${AI_MODEL} failed temporarily; switching to fallback model.`);
      }

      const shouldFallback = primaryFailed || (upstream && RETRYABLE_AI_STATUSES.has(upstream.status));
      if (shouldFallback && AI_FALLBACK_MODEL && AI_FALLBACK_MODEL !== AI_MODEL) {
        console.warn(`Trying Gemini fallback model ${AI_FALLBACK_MODEL}.`);
        try {
          const fallbackUpstream = await fetchWithRetry(makeGeminiRequest(AI_FALLBACK_MODEL), 1);
          upstream = fallbackUpstream;
          if (fallbackUpstream.ok) {
            responseModel = AI_FALLBACK_MODEL;
            console.log(`Gemini fallback succeeded using ${AI_FALLBACK_MODEL}.`);
          } else {
            console.error(`Gemini fallback model ${AI_FALLBACK_MODEL} failed with status ${fallbackUpstream.status}.`);
          }
        } catch (error) {
          console.error(`Gemini fallback model ${AI_FALLBACK_MODEL} request failed:`, error instanceof Error ? error.message : 'Unknown error');
          if (primaryFailed) throw error;
        }
      } else if (primaryFailed) {
        throw new Error('Primary Gemini request failed and no distinct fallback model is configured.');
      }
    } else if (AI_PROVIDER === 'openai') {
      upstream = await fetchWithRetry(() => fetch(AI_BASE_URL + '/chat/completions', {
        method: 'POST',
        headers: {
          'authorization': 'Bearer ' + OPENAI_API_KEY,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ model: AI_MODEL, messages, temperature: planning || executing || discovering ? 0.2 : 0.4 }),
        signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
      }), 2);
    } else {
      return send(res, 503, { error: 'Unsupported AI_PROVIDER. Use gemini or openai.' }, origin);
    }
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const providerError = result?.error && typeof result.error === 'object'
        ? {
            message: typeof result.error.message === 'string' ? result.error.message.slice(0, 500) : 'No provider message supplied.',
            type: typeof result.error.status === 'string' ? result.error.status.slice(0, 100) : (typeof result.error.type === 'string' ? result.error.type.slice(0, 100) : undefined),
            code: typeof result.error.code === 'string' ? String(result.error.code).slice(0, 100) : undefined,
          }
        : { message: 'The provider returned an unreadable error response.' };
      console.error('AI provider request failed:', JSON.stringify({
        status: upstream.status,
        error: providerError,
      }));
      return send(res, 502, {
        error: 'AI provider request failed.',
        providerStatus: upstream.status,
        providerError,
      }, origin);
    }
    const reply = AI_PROVIDER === 'gemini'
      ? result?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('')
      : result?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) {
      return send(res, 502, { error: 'AI provider returned an empty response.' }, origin);
    }
    if (planning || executing || discovering) {
      try {
        const plan = extractJsonObject(reply);
        if (discovering) {
          if (!plan || typeof plan.summary !== 'string' || !Array.isArray(plan.opportunities) || plan.opportunities.length !== 3) throw new Error('Discovery must return exactly three opportunities.');
          const opportunities = plan.opportunities.map(x => {
            if (!x || typeof x.title !== 'string' || typeof x.audience !== 'string' || typeof x.problem !== 'string' || typeof x.idea !== 'string' || typeof x.startupCost !== 'string' || typeof x.zeroCapitalPath !== 'string') throw new Error('Discovery opportunity is incomplete.');
            return { title:x.title.slice(0,140), audience:x.audience.slice(0,300), problem:x.problem.slice(0,500), idea:x.idea.slice(0,900), startupCost:x.startupCost.slice(0,240), zeroCapitalPath:x.zeroCapitalPath.slice(0,700), validationSteps:Array.isArray(x.validationSteps)?x.validationSteps.filter(v=>typeof v==='string').slice(0,4).map(v=>v.slice(0,240)):[], risks:Array.isArray(x.risks)?x.risks.filter(v=>typeof v==='string').slice(0,3).map(v=>v.slice(0,240)):[], evidenceNeeded:Array.isArray(x.evidenceNeeded)?x.evidenceNeeded.filter(v=>typeof v==='string').slice(0,3).map(v=>v.slice(0,240)):[] };
          });
          if (opportunities.some(opportunity => !isSupportedBusinessOpportunity(opportunity))) return send(res, 422, { error: 'GOJO produced an option outside the supported business categories. Please retry discovery.' }, origin);
          const researchCountry = message.toLowerCase().includes('qatar') ? 'QA' : 'ALL';
          const researchedOpportunities = await Promise.all(opportunities.map(async opportunity => {
            const query = opportunityQuery(opportunity);
            const research = await searchMarketEvidence(query, researchCountry);
            return { ...opportunity, research };
          }));
          const hasSources = researchedOpportunities.some(item => item.research.status === 'sources_found');
          const allSources = researchedOpportunities.every(item => item.research.status === 'sources_found');
          const researchStatus = allSources ? 'sources_found' : hasSources ? 'partial' : researchedOpportunities.every(item => item.research.status === 'no_sources') ? 'no_sources' : 'unavailable';
          return send(res, 200, { discovery: { summary: plan.summary.slice(0,1200), researchStatus, researchMode: RESEARCH_MODE, opportunities: rankOpportunities(researchedOpportunities) }, model: responseModel }, origin);
        }
        if (executing) {
          const allowedAgents = new Set(['Research Agent', 'Website Agent', 'Marketing Agent', 'Sales Agent', 'Finance Agent']);
          if (!plan || typeof plan.summary !== 'string' || !Array.isArray(plan.agentResults) || plan.agentResults.length < 1 || plan.agentResults.length > 5) throw new Error('Invalid execution result.');
          plan.agentResults = plan.agentResults.filter(x => x && allowedAgents.has(x.agent) && typeof x.title === 'string' && typeof x.deliverable === 'string').slice(0, 5).map(x => ({ agent: x.agent, title: x.title.slice(0, 140), deliverable: x.deliverable.slice(0, 7000), nextTasks: Array.isArray(x.nextTasks) ? x.nextTasks.filter(t => typeof t === 'string').slice(0, 5).map(t => t.slice(0, 240)) : [], needsExternalVerification: Array.isArray(x.needsExternalVerification) ? x.needsExternalVerification.filter(t => typeof t === 'string').slice(0, 5).map(t => t.slice(0, 240)) : [] }));
          if (plan.agentResults.length < 1) throw new Error('Execution result contained no valid specialist deliverables.');
          plan.approvalRequired = Array.isArray(plan.approvalRequired) ? plan.approvalRequired.filter(x => typeof x === 'string').slice(0, 8) : [];
          return send(res, 200, { run: plan, model: responseModel }, origin);
        }
        const allowedAgents = new Set(['Research Agent', 'Website Agent', 'Marketing Agent', 'Sales Agent', 'Finance Agent']);
        if (!plan || typeof plan.summary !== 'string' || !Array.isArray(plan.workstreams) || plan.workstreams.length < 1 || plan.workstreams.length > 5) throw new Error('Invalid plan structure.');
        plan.workstreams = plan.workstreams.filter(w => w && allowedAgents.has(w.agent) && typeof w.title === 'string' && typeof w.objective === 'string' && Array.isArray(w.tasks)).slice(0, 5).map(w => ({ agent: w.agent, title: w.title.slice(0, 120), objective: w.objective.slice(0, 500), tasks: w.tasks.filter(t => typeof t === 'string').slice(0, 4).map(t => t.slice(0, 240)) }));
        if (plan.workstreams.length < 1) throw new Error('Plan contained no valid specialist workstreams.');
        plan.risks = Array.isArray(plan.risks) ? plan.risks.filter(x => typeof x === 'string').slice(0, 6) : [];
        plan.approvalRequired = Array.isArray(plan.approvalRequired) ? plan.approvalRequired.filter(x => typeof x === 'string').slice(0, 6) : [];
        return send(res, 200, { plan, model: responseModel }, origin);
      } catch (structuredError) {
        console.error('Invalid AI structured result:', structuredError instanceof Error ? structuredError.message : 'Unknown structured-output error');
        return send(res, 502, { error: 'The AI agent returned an invalid structured result.', detail: structuredError instanceof Error ? structuredError.message.slice(0, 240) : 'Unable to parse or validate the AI response.', retryable: true }, origin);
      }
    }
    return send(res, 200, { reply: reply.trim(), model: responseModel }, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    const isTimeout = isTimeoutError(error);
    if (isTimeout) console.error('AI request timed out:', message);
    else console.error('Request failed:', message);
    const status = message.includes('too large') ? 413 : error instanceof SyntaxError || message.includes('JSON') ? 400 : isTimeout ? 504 : 500;
    return send(res, status, {
      error: isTimeout ? 'The AI provider took too long to respond. Please try again.' : status === 500 ? 'The server could not complete the request.' : message,
    }, origin);
  } finally {
    activeAiRequests = Math.max(0, activeAiRequests - 1);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SATORO GOJO backend listening on ${HOST}:${PORT}`);
});
