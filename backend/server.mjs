import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ACCESS_TOKEN = process.env.GOJO_ACCESS_TOKEN || '';
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_PROVIDER = (process.env.AI_PROVIDER || 'openai').trim().toLowerCase();
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const AI_MODEL = process.env.AI_MODEL || '';
const AI_FALLBACK_MODEL = process.env.AI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';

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

const RETRYABLE_AI_STATUSES = new Set([429, 500, 502, 503, 504]);
const AI_REQUEST_TIMEOUT_MS = 18_000;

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

async function fetchWithRetry(makeRequest, attempts = 2) {
  let lastResponse;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    lastResponse = await makeRequest();
    if (!RETRYABLE_AI_STATUSES.has(lastResponse.status) || attempt === attempts - 1) return lastResponse;
    const delayMs = 800;
    console.warn(`AI provider temporary error ${lastResponse.status}; retrying in ${delayMs}ms (attempt ${attempt + 2}/${attempts}).`);
    await new Promise(resolve => setTimeout(resolve, delayMs));
  }
  return lastResponse;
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
  if (supplied.length !== ACCESS_TOKEN.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(ACCESS_TOKEN));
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

  if (!((req.method === 'GET' && url.pathname === '/api/status') || (req.method === 'POST' && ['/api/chat', '/api/plan', '/api/execute', '/api/discover'].includes(url.pathname)))) {
    return send(res, 404, { error: 'Route not found.' }, origin);
  }
  if (!rateAllowed(getClientIp(req))) {
    return send(res, 429, { error: 'Too many requests. Try again shortly.' }, origin);
  }
  if (!authorized(req)) {
    return send(res, 401, { error: 'Backend access is not configured or the access token is invalid.' }, origin);
  }
  if (req.method === 'GET' && url.pathname === '/api/status') {
    return send(res, 200, { ok: true, authenticated: true, aiConfigured: Boolean(AI_API_KEY && AI_MODEL) }, origin);
  }
  if (!AI_API_KEY || !AI_MODEL) {
    return send(res, 503, { error: 'AI provider is not configured yet. Set AI_API_KEY and AI_MODEL on the server.' }, origin);
  }

  try {
    const body = await readJson(req);
    const planning = url.pathname === '/api/plan';
    const executing = url.pathname === '/api/execute';
    const discovering = url.pathname === '/api/discover';
    const message = typeof (planning || executing || discovering ? body.goal : body.message) === 'string' ? (planning || executing || discovering ? body.goal : body.message).trim() : '';
    if (!message || message.length > 8000) {
      return send(res, 400, { error: (planning || executing || discovering ? 'Goal' : 'Message') + ' must contain 1–8000 characters.' }, origin);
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
      ? 'You are the SATORO GOJO opportunity discovery and executive recommendation engine. Generate exactly 3 distinct, realistic business opportunities aligned with the owner-provided business direction and target market. If the owner names a category, keep all three options relevant to that category while varying customer, offer or delivery model. Respect an explicitly supplied target market; use Qatar only when the owner does not specify a market, and never assume a city. Prioritise zero upfront capital, then very low startup cost. Make the options meaningfully different in customer, offer and delivery model. Do not claim live research, verified demand, contacted customers, confirmed suppliers, checked competitors or legal requirements. Do not invent market statistics. Clearly label every estimate as an assumption, not a forecast. Prefer ideas that can be tested manually with free tools. For each option provide: title, audience, problem, idea, startupCost (currency and itemised assumptions where possible), firstTest (a free practical test), risk, revenueModel, pricingAssumption (clearly hypothetical), monthlyCostAssumption (clearly hypothetical), timeToFirstSale (range and assumptions, not a promise), difficulty (Low/Medium/High), and confidence (Low/Medium/High, based on how many assumptions remain). Also provide recommendedIndex (0-based), recommendationReason (why it is the strongest starting option), and keyUnknowns (2–4 facts the owner must validate before committing). Output ONLY valid JSON with shape {"recommendedIndex":0,"recommendationReason":"...","keyUnknowns":["..."],"opportunities":[{"title":"...","audience":"...","problem":"...","idea":"...","startupCost":"...","firstTest":"...","risk":"...","revenueModel":"...","pricingAssumption":"...","monthlyCostAssumption":"...","timeToFirstSale":"...","difficulty":"Low","confidence":"Low"}]}. Rank options by practical suitability, not imagined profit. Never guarantee revenue or imply research was performed.'
      : executing
      ? 'You are the SATORO GOJO AI workforce execution engine. The user has approved generating internal work products for a business goal. Produce concrete useful drafts and analyses for each supplied specialist workstream. Do not browse or claim to have verified live facts; clearly label assumptions and research questions that need real-world validation. Do not publish, send messages, contact people, access accounts, spend money, or change external systems. Output ONLY valid JSON, no markdown, with this shape: {"summary":"string","agentResults":[{"agent":"one of Research Agent, Website Agent, Marketing Agent, Sales Agent, Finance Agent","title":"string","deliverable":"substantial useful draft or analysis in plain text","nextTasks":["string"],"needsExternalVerification":["string"]}],"approvalRequired":["external action requiring owner approval"]}. Return one result per supplied workstream, concise but actionable. Never suggest deception, spam, or bypassing platform rules.'
      : planning
      ? 'You are the CEO planning agent for SATORO GOJO. Turn the owner goal into a realistic, low-cost plan. You coordinate exactly these specialist roles: Research Agent, Website Agent, Marketing Agent, Sales Agent, Finance Agent. Do not claim work has been executed. Output ONLY valid JSON, no markdown, with this shape: {"summary":"string","firstStep":"string","workstreams":[{"agent":"one of Research Agent, Website Agent, Marketing Agent, Sales Agent, Finance Agent","title":"string","objective":"string","tasks":["string"]}],"risks":["string"],"approvalRequired":["string"]}. Include 3-5 relevant workstreams, 2-4 actionable tasks per workstream, concise text, realistic free-first actions. Never suggest deception, spam, or bypassing platform rules. Any publishing, sending, account changes or spending must be listed under approvalRequired.'
      : 'You are GOJO, the planning assistant inside SATORO GOJO. Help the owner research, plan and manage legitimate business projects. Be clear about uncertainty. Do not claim to have performed external actions. Prepare plans and drafts; ask for explicit approval before sending messages, spending money, publishing content, or changing external accounts.';
    const safeSystemPrompt = systemPrompt + ' Keep all business guidance lawful, age-appropriate and proportionate to the user\'s legal eligibility. Never recommend restricted or age-gated goods or services, adult content, gambling, intoxicants, weapons, or high-risk financial or health products. Never help bypass age limits, identity checks, laws or platform rules. Do not advise meeting strangers alone or sharing personal data. For users who are not legally eligible to act independently, do not guide signing contracts, registering accounts, opening financial/payment accounts or spending money without appropriate parent or guardian involvement. Flag legal, financial, safety and regulatory obligations for qualified professional verification. Keep outreach consent-based and never spam.';
    const messages = [
      { role: 'system', content: safeSystemPrompt },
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
        'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
        {
          method: 'POST',
          headers: {
            'x-goog-api-key': AI_API_KEY,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: safeSystemPrompt }] },
            contents: geminiContents,
            generationConfig: planning || executing || discovering ? { temperature: 0.2, responseMimeType: 'application/json' } : { temperature: 0.4 },
          }),
          signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
        },
      );
      let primaryTimedOut = false;
      try {
        upstream = await fetchWithRetry(makeGeminiRequest(AI_MODEL), 2);
      } catch (error) {
        if (!error || (error.name !== 'TimeoutError' && error.name !== 'AbortError')) throw error;
        primaryTimedOut = true;
        console.warn(`Primary Gemini model ${AI_MODEL} timed out; switching to fallback model.`);
      }

      const shouldFallback = primaryTimedOut || (upstream && RETRYABLE_AI_STATUSES.has(upstream.status));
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
          if (primaryTimedOut) throw error;
        }
      } else if (primaryTimedOut) {
        throw new Error('Primary Gemini request timed out and no distinct fallback model is configured.');
      }
    } else if (AI_PROVIDER === 'openai') {
      upstream = await fetch(AI_BASE_URL + '/chat/completions', {
        method: 'POST',
        headers: {
          'authorization': 'Bearer ' + AI_API_KEY,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ model: AI_MODEL, messages, temperature: 0.4 }),
        signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
      });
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
          if (!plan || !Array.isArray(plan.opportunities) || plan.opportunities.length !== 3 || !Number.isInteger(plan.recommendedIndex) || plan.recommendedIndex < 0 || plan.recommendedIndex > 2 || typeof plan.recommendationReason !== 'string' || !Array.isArray(plan.keyUnknowns)) throw new Error('Invalid executive opportunity shortlist.');
          const required = ['title','audience','problem','idea','startupCost','firstTest','risk','revenueModel','pricingAssumption','monthlyCostAssumption','timeToFirstSale','difficulty','confidence'];
          const opportunities = plan.opportunities.filter(x => x && required.every(k => typeof x[k] === 'string' && x[k].trim())).map(x => ({ title:x.title.slice(0,120), audience:x.audience.slice(0,240), problem:x.problem.slice(0,500), idea:x.idea.slice(0,700), startupCost:x.startupCost.slice(0,240), firstTest:x.firstTest.slice(0,400), risk:x.risk.slice(0,300), revenueModel:x.revenueModel.slice(0,300), pricingAssumption:x.pricingAssumption.slice(0,300), monthlyCostAssumption:x.monthlyCostAssumption.slice(0,300), timeToFirstSale:x.timeToFirstSale.slice(0,240), difficulty:['Low','Medium','High'].includes(x.difficulty)?x.difficulty:'Medium', confidence:['Low','Medium','High'].includes(x.confidence)?x.confidence:'Low' }));
          if (opportunities.length !== 3) throw new Error('Executive shortlist must contain exactly three complete options.');
          const keyUnknowns = plan.keyUnknowns.filter(x => typeof x === 'string' && x.trim()).slice(0, 5).map(x => x.slice(0,300));
          return send(res, 200, { opportunities, recommendedIndex:plan.recommendedIndex, recommendationReason:plan.recommendationReason.slice(0,800), keyUnknowns, model: responseModel }, origin);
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
    const status = message.includes('too large') ? 413 : message.includes('JSON') ? 400 : isTimeout ? 504 : 500;
    return send(res, status, {
      error: isTimeout ? 'The AI provider took too long to respond. Please try again.' : status === 500 ? 'The server could not complete the request.' : message,
    }, origin);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SATORO GOJO backend listening on ${HOST}:${PORT}`);
});
