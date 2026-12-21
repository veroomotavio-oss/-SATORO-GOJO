import http from 'node:http';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ACCESS_TOKEN = process.env.GOJO_ACCESS_TOKEN || '';
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const AI_MODEL = process.env.AI_MODEL || '';

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const requestCounts = new Map();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 30;
const MAX_BODY = 24 * 1024;

function send(res, status, data, origin = '') {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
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
    requestCounts.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  current.count += 1;
  return current.count <= MAX_REQUESTS;
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > MAX_BODY) throw new Error('Request body too large.');
  }
  return raw ? JSON.parse(raw) : {};
}

function authorized(req) {
  if (!ACCESS_TOKEN) return false;
  const header = req.headers.authorization || '';
  const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
  return supplied.length === ACCESS_TOKEN.length &&
    Buffer.from(supplied).equals(Buffer.from(ACCESS_TOKEN));
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (origin && allowedOrigins.length && !allowedOrigins.includes(origin)) {
    return send(res, 403, { error: 'Origin not allowed.' });
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization',
      ...(origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
    });
    return res.end();
  }

  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, {
      ok: true,
      service: 'satoro-gojo-backend',
      aiConfigured: Boolean(AI_API_KEY && AI_MODEL),
      authenticationConfigured: Boolean(ACCESS_TOKEN),
    }, origin);
  }

  if (req.method !== 'POST' || url.pathname !== '/api/chat') {
    return send(res, 404, { error: 'Route not found.' }, origin);
  }
  if (!rateAllowed(getClientIp(req))) {
    return send(res, 429, { error: 'Too many requests. Try again shortly.' }, origin);
  }
  if (!authorized(req)) {
    return send(res, 401, { error: 'Backend access is not configured or the access token is invalid.' }, origin);
  }
  if (!AI_API_KEY || !AI_MODEL) {
    return send(res, 503, { error: 'AI provider is not configured yet. Set AI_API_KEY and AI_MODEL on the server.' }, origin);
  }

  try {
    const body = await readJson(req);
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 8000) {
      return send(res, 400, { error: 'Message must contain 1–8000 characters.' }, origin);
    }
    const history = Array.isArray(body.history) ? body.history.slice(-12) : [];
    const messages = [
      {
        role: 'system',
        content: 'You are GOJO, the planning assistant inside SATORO GOJO. Help the owner research, plan and manage legitimate business projects. Be clear about uncertainty. Do not claim to have performed external actions. Prepare plans and drafts; ask for explicit approval before sending messages, spending money, publishing content, or changing external accounts.',
      },
      ...history.filter(item =>
        item && ['user', 'assistant'].includes(item.role) &&
        typeof item.content === 'string'
      ).map(item => ({ role: item.role, content: item.content.slice(0, 4000) })),
      { role: 'user', content: message },
    ];

    const upstream = await fetch(AI_BASE_URL + '/chat/completions', {
      method: 'POST',
      headers: {
        'authorization': 'Bearer ' + AI_API_KEY,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: AI_MODEL, messages, temperature: 0.4 }),
      signal: AbortSignal.timeout(45_000),
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return send(res, 502, { error: 'AI provider request failed.', providerStatus: upstream.status }, origin);
    }
    const reply = result?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) {
      return send(res, 502, { error: 'AI provider returned an empty response.' }, origin);
    }
    return send(res, 200, { reply: reply.trim(), model: AI_MODEL }, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    const status = message.includes('too large') ? 413 : message.includes('JSON') ? 400 : 500;
    return send(res, status, { error: status === 500 ? 'The server could not complete the request.' : message }, origin);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SATORO GOJO backend listening on ${HOST}:${PORT}`);
});
