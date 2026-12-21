import AsyncStorage from '@react-native-async-storage/async-storage';

export const BACKEND_URL_KEY = 'satoro-gojo-ai-backend-url';
export const BACKEND_TOKEN_KEY = 'satoro-gojo-backend-access-token';
export type ChatMessage = { role: 'user' | 'assistant'; content: string };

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
  const [url, token] = await Promise.all([AsyncStorage.getItem(BACKEND_URL_KEY), AsyncStorage.getItem(BACKEND_TOKEN_KEY)]);
  return { url: (url || '').replace(/\/$/, ''), token: token || '' };
}

export async function checkGojoBackend(): Promise<{reachable:boolean;aiConfigured:boolean;message:string}> {
  const {url,token}=await getBackendSettings();
  if(!url||!token)return {reachable:false,aiConfigured:false,message:'Save the backend URL and access token in AI Connection.'};
  try {
    const response=await fetch(url+'/api/status',{headers:{authorization:'Bearer '+token}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)return {reachable:false,aiConfigured:false,message:typeof data.error==='string'?data.error:'Backend status check failed.'};
    const aiConfigured=data.aiConfigured===true;
    return {reachable:true,aiConfigured,message:aiConfigured?'Backend is reachable and AI provider configuration is present.':'Backend is reachable, but the server AI provider is not configured.'};
  } catch {
    return {reachable:false,aiConfigured:false,message:'Could not reach the backend. Check the server URL and internet connection.'};
  }
}

export async function sendGojoMessage(message: string, history: ChatMessage[]) {
  const { url, token } = await getBackendSettings();
  if (!url) throw new Error('Add and save your backend URL in AI Connection first.');
  if (!token) throw new Error('Add your backend access token in AI Connection first.');
  const response = await fetch(url + '/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ message, history: history.slice(-12) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(getBackendError(data, 'GOJO could not complete that request.'));
  if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('The AI server returned an empty response.');
  return data.reply.trim();
}


export type GojoOpportunityIdea = {title:string;audience:string;problem:string;idea:string;startupCost:string;firstTest:string;risk:string;revenueModel:string;pricingAssumption:string;monthlyCostAssumption:string;timeToFirstSale:string;difficulty:'Low'|'Medium'|'High';confidence:'Low'|'Medium'|'High'};
export type GojoOpportunityShortlist = {opportunities:GojoOpportunityIdea[];recommendedIndex:number;recommendationReason:string;keyUnknowns:string[]};
export async function discoverGojoOpportunities(goal:string):Promise<GojoOpportunityShortlist>{
 const {url,token}=await getBackendSettings();
 if(!url)throw new Error('Add and save your backend URL in AI Connection first.');
 if(!token)throw new Error('Add your backend access token in AI Connection first.');
 const response=await fetch(url+'/api/discover',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({goal})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(getBackendError(data,'GOJO could not discover opportunities.'));
 if(!Array.isArray(data.opportunities)||data.opportunities.length!==3||!Number.isInteger(data.recommendedIndex)||data.recommendedIndex<0||data.recommendedIndex>=3||typeof data.recommendationReason!=='string'||!Array.isArray(data.keyUnknowns))throw new Error('The discovery service returned an invalid shortlist.');
 return data as GojoOpportunityShortlist;
}

export type GojoWorkstream = { agent: string; title: string; objective: string; tasks: string[] };
export type GojoPlan = { summary: string; firstStep?: string; workstreams: GojoWorkstream[]; risks: string[]; approvalRequired: string[] };

export async function createGojoPlan(goal: string): Promise<GojoPlan> {
  const { url, token } = await getBackendSettings();
  if (!url) throw new Error('Add and save your backend URL in AI Connection first.');
  if (!token) throw new Error('Add your backend access token in AI Connection first.');
  const response = await fetch(url + '/api/plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ goal }),
  });
  const data = await response.json().catch(() => ({}));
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
  const response = await fetch(url + '/api/execute', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ goal, workstreams }),
  });
  const data = await response.json().catch(() => ({}));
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
