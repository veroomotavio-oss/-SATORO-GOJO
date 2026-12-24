import AsyncStorage from '@react-native-async-storage/async-storage';
import { notifyCloudAccountChanged } from './cloud-account';
import { getSecureItem, setSecureItem } from './secure-storage';

export const BACKEND_URL_KEY = 'satoro-gojo-ai-backend-url';
export const BACKEND_TOKEN_KEY = 'satoro-gojo-backend-access-token';
export const ACCOUNT_ACCESS_TOKEN_KEY = 'satoro-gojo-cloud-account-token';
export const ACCOUNT_REFRESH_TOKEN_KEY = 'satoro-gojo-cloud-refresh-token';
export const ACCOUNT_EMAIL_KEY = 'satoro-gojo-cloud-account-email';
export type ChatMessage = { role: 'user' | 'assistant'; content: string };

const CLIENT_REQUEST_TIMEOUT_MS = 45_000;

export async function fetchGojoWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CLIENT_REQUEST_TIMEOUT_MS);
  const timeoutError = () => new Error('The request timed out. Check your connection and try again.');
  const clearRequestTimeout = () => clearTimeout(timeout);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const readJson = response.json.bind(response);
    response.json = async () => {
      try {
        return await readJson();
      } catch (error) {
        if (controller.signal.aborted) throw timeoutError();
        throw error;
      } finally {
        clearRequestTimeout();
      }
    };
    return response;
  } catch (error) {
    clearRequestTimeout();
    if (controller.signal.aborted) throw timeoutError();
    throw error;
  }
}


async function readGojoResponseData(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch {
    if (response.ok) {
      throw new Error('The server returned an invalid or incomplete response. Please try again.');
    }
    return {};
  }
}

function getBackendError(data: any, fallback: string) {
  const message = typeof data?.error === 'string' ? data.error : fallback;
  const provider = data?.providerError;
  const details = [
    typeof data?.providerStatus === 'number' ? `HTTP ${data.providerStatus}` : '',
    typeof provider?.message === 'string' ? provider.message : '',
    typeof provider?.type === 'string' ? provider.type : '',
    typeof provider?.code === 'string' ? `code: ${provider.code}` : '',
  ].filter(Boolean);
  return details.length ? `${message} (${details.join(' · ')})` : message;
}

export async function getBackendSettings() {
  const [url, secureToken] = await Promise.all([
    AsyncStorage.getItem(BACKEND_URL_KEY),
    getSecureItem(BACKEND_TOKEN_KEY),
  ]);
  let token = secureToken || '';

  // Migrate tokens saved by older app versions into encrypted native storage.
  if (!token) {
    const legacyToken = await AsyncStorage.getItem(BACKEND_TOKEN_KEY);
    if (legacyToken) {
      token = legacyToken;
      await setSecureItem(BACKEND_TOKEN_KEY, legacyToken);
      await AsyncStorage.removeItem(BACKEND_TOKEN_KEY);
    }
  }

  return { url: (url || '').replace(/\/$/, ''), token };
}

export async function sendGojoMessage(message: string, history: ChatMessage[]) {
  const { url, token } = await getBackendSettings();
  if (!url) throw new Error('Add and save your backend URL in AI Connection first.');
  if (!token) throw new Error('Add your backend access token in AI Connection first.');
  const response = await fetchGojoWithTimeout(url + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ message, history: history.slice(-12) }),
  });
  const data = await readGojoResponseData(response);
  if (!response.ok) throw new Error(getBackendError(data, 'GOJO could not complete that request.'));
  if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('The AI server returned an empty response.');
  return data.reply.trim();
}

export type GojoResearchSource = { title:string; url:string; publisher:string; excerpt:string; pageAge:string|null; retrievedAt:string };
export type GojoOpportunityResearch = { status:'sources_found'|'no_sources'|'not_configured'|'unavailable'; provider:string|null; retrievedAt:string; query:string; sources:GojoResearchSource[]; note:string };
export type GojoDiscoveryOpportunity = { title:string; audience:string; problem:string; idea:string; startupCost:string; zeroCapitalPath:string; validationSteps:string[]; risks:string[]; evidenceNeeded:string[]; research:GojoOpportunityResearch };
export type GojoDiscovery = { summary:string; researchStatus:'sources_found'|'partial'|'not_configured'|'no_sources'|'unavailable'; opportunities:GojoDiscoveryOpportunity[] };

export async function discoverGojoOpportunities(context = 'Prioritize zero-capital business ideas that can be tested online or locally in Qatar. Do not assume the owner has startup funds.'): Promise<GojoDiscovery> {
  const { url, token } = await getBackendSettings();
  if (!url) throw new Error('Add and save your backend URL in AI Connection first.');
  if (!token) throw new Error('Add your backend access token in AI Connection first.');
  const response = await fetchGojoWithTimeout(url + '/api/discover', { method:'POST', headers:{'content-type':'application/json',authorization:'Bearer '+token}, body:JSON.stringify({context}) });
  const data = await readGojoResponseData(response);
  if (!response.ok) throw new Error(getBackendError(data,'GOJO could not discover opportunities.'));
  if (!data.discovery || !Array.isArray(data.discovery.opportunities) || data.discovery.opportunities.length !== 3) throw new Error('The discovery service returned an invalid result.');
  return data.discovery as GojoDiscovery;
}

export type GojoWorkstream = { agent: string; title: string; objective: string; tasks: string[] };
export type GojoPlan = { summary: string; firstStep?: string; workstreams: GojoWorkstream[]; risks: string[]; approvalRequired: string[] };

export async function createGojoPlan(goal: string): Promise<GojoPlan> {
  const { url, token } = await getBackendSettings();
  if (!url) throw new Error('Add and save your backend URL in AI Connection first.');
  if (!token) throw new Error('Add your backend access token in AI Connection first.');
  const response = await fetchGojoWithTimeout(url + '/api/plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ goal }),
  });
  const data = await readGojoResponseData(response);
  if (!response.ok) throw new Error(getBackendError(data, 'GOJO could not create a plan.'));
  if (!data.plan || !Array.isArray(data.plan.workstreams)) throw new Error('The planning service returned an invalid plan.');
  return data.plan as GojoPlan;
}

export type GojoAgentResult = {
  agent: string;
  title: string;
  deliverable: string;
  nextTasks: string[];
  needsExternalVerification: string[];
};
export type GojoExecutionRun = {
  id: string;
  createdAt: string;
  goal: string;
  summary: string;
  agentResults: GojoAgentResult[];
  approvalRequired: string[];
};
const GOJO_RUNS_KEY = 'satoro-gojo-agent-runs-v1';

export async function executeGojoPlan(goal: string, workstreams: GojoWorkstream[]): Promise<GojoExecutionRun> {
  const { url, token } = await getBackendSettings();
  if (!url) throw new Error('Add and save your backend URL in AI Connection first.');
  if (!token) throw new Error('Add your backend access token in AI Connection first.');
  if (!workstreams.length || workstreams.length > 5) throw new Error('A plan with 1–5 specialist workstreams is required.');
  const response = await fetchGojoWithTimeout(url + '/api/execute', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ goal, workstreams }),
  });
  const data = await readGojoResponseData(response);
  if (!response.ok) throw new Error(getBackendError(data, 'GOJO could not execute the work plan.'));
  if (!data.run || !Array.isArray(data.run.agentResults)) throw new Error('The execution service returned an invalid result.');
  const run: GojoExecutionRun = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    createdAt: new Date().toISOString(),
    goal,
    summary: String(data.run.summary || ''),
    agentResults: data.run.agentResults,
    approvalRequired: Array.isArray(data.run.approvalRequired) ? data.run.approvalRequired : [],
  };
  return run;
}

export async function saveGojoRun(run: GojoExecutionRun) {
  const existing = await loadGojoRuns();
  await AsyncStorage.setItem(GOJO_RUNS_KEY, JSON.stringify([run, ...existing.filter(x => x.id !== run.id)].slice(0, 20)));
}

export async function loadGojoRuns(): Promise<GojoExecutionRun[]> {
  const raw = await AsyncStorage.getItem(GOJO_RUNS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}



async function cloudRunsRequest(method: 'GET' | 'POST', run?: GojoExecutionRun) {
  const { url, token } = await getBackendSettings();
  if (!url || !token) throw new Error('Backend connection is not configured.');
  const send = (userToken: string) => fetchGojoWithTimeout(url + '/api/runs', {
    method,
    headers: {
      ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
      authorization: 'Bearer ' + token,
      'x-gojo-user-token': userToken,
    },
    ...(method === 'POST' && run ? { body: JSON.stringify({
      clientRunId: run.id,
      goal: run.goal,
      summary: run.summary,
      agentResults: run.agentResults,
      approvalRequired: run.approvalRequired,
    }) } : {}),
  });
  let accessToken = await getSecureItem(ACCOUNT_ACCESS_TOKEN_KEY);
  if (!accessToken) throw new Error('Sign in to your cloud account to sync agent history.');
  let response = await send(accessToken);
  if (response.status === 401) {
    const renewed = await refreshCloudAccessToken();
    if (renewed) {
      accessToken = renewed;
      response = await send(accessToken);
    }
  }
  const data = await readGojoResponseData(response);
  if (!response.ok) throw new Error(getBackendError(data, 'Cloud agent history request failed.'));
  return data;
}

export async function loadCloudGojoRuns(): Promise<GojoExecutionRun[]> {
  const data = await cloudRunsRequest('GET');
  if (!Array.isArray(data.runs)) return [];
  return data.runs.map((row: any) => ({
    id: String(row.client_run_id || row.id),
    createdAt: String(row.created_at),
    goal: String(row.goal || ''),
    summary: String(row.summary || ''),
    agentResults: Array.isArray(row.agent_results) ? row.agent_results : [],
    approvalRequired: Array.isArray(row.approval_required) ? row.approval_required : [],
  })).slice(0, 20);
}

export async function saveCloudGojoRun(run: GojoExecutionRun) {
  return cloudRunsRequest('POST', run);
}

export async function createCloudAccount(email: string, password: string) {
  return accountRequest('/api/account/signup', email, password);
}

export async function signInCloudAccount(email: string, password: string) {
  return accountRequest('/api/account/login', email, password);
}

async function accountRequest(path: string, email: string, password: string) {
  const { url, token } = await getBackendSettings();
  if (!url || !token) throw new Error('Set and save the backend URL and access token in AI Connection first.');
  const response = await fetchGojoWithTimeout(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  const data = await readGojoResponseData(response);
  if (!response.ok && response.status !== 202) throw new Error(getBackendError(data, 'Cloud account request failed.'));
  return data as { accessToken?: string; refreshToken?: string | null; needsEmailConfirmation?: boolean; message?: string; user?: { id: string; email: string } | null };
}

export async function fetchCloudWorkspace(accessToken: string) {
  return await cloudWorkspaceRequest('/api/workspace', accessToken, 'GET') as { data: Record<string, unknown> | null; updatedAt: string | null; revision: number };
}

export async function saveCloudWorkspace(accessToken: string, workspace: Record<string, unknown>, expectedRevision: number) {
  return await cloudWorkspaceRequest('/api/workspace', accessToken, 'POST', workspace, expectedRevision) as { saved: boolean; updatedAt: string; revision: number };
}

async function refreshCloudAccessToken(): Promise<string | null> {
  const refreshToken = await getSecureItem(ACCOUNT_REFRESH_TOKEN_KEY);
  if (!refreshToken) return null;
  const { url, token } = await getBackendSettings();
  if (!url || !token) return null;
  const response = await fetchGojoWithTimeout(url + '/api/account/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ refreshToken }),
  });
  const data = await readGojoResponseData(response);
  if (!response.ok || typeof data.accessToken !== 'string') return null;
  await setSecureItem(ACCOUNT_ACCESS_TOKEN_KEY, data.accessToken);
  if (typeof data.refreshToken === 'string') await setSecureItem(ACCOUNT_REFRESH_TOKEN_KEY, data.refreshToken);
  notifyCloudAccountChanged();
  return data.accessToken;
}

async function cloudWorkspaceRequest(path: string, accessToken: string, method: 'GET' | 'POST', workspace?: Record<string, unknown>, expectedRevision?: number) {
  const { url, token } = await getBackendSettings();
  if (!url || !token) throw new Error('Backend connection is not configured.');
  const send = (userToken: string) => fetchGojoWithTimeout(url + path, {
    method,
    headers: {
      ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
      authorization: 'Bearer ' + token,
      'x-gojo-user-token': userToken,
    },
    ...(method === 'POST' ? { body: JSON.stringify({ data: workspace, expectedRevision }) } : {}),
  });
  let response = await send(accessToken);
  if (response.status === 401) {
    const renewed = await refreshCloudAccessToken();
    if (renewed) response = await send(renewed);
  }
  const data = await readGojoResponseData(response);
  if (!response.ok) throw new Error(getBackendError(data, method === 'GET' ? 'Could not load cloud workspace.' : 'Could not save cloud workspace.'));
  return data;
}
