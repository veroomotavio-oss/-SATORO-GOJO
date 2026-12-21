import AsyncStorage from '@react-native-async-storage/async-storage';

export const BACKEND_URL_KEY = 'satoro-gojo-ai-backend-url';
export const BACKEND_TOKEN_KEY = 'satoro-gojo-backend-access-token';
export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export async function getBackendSettings() {
  const [url, token] = await Promise.all([AsyncStorage.getItem(BACKEND_URL_KEY), AsyncStorage.getItem(BACKEND_TOKEN_KEY)]);
  return { url: (url || '').replace(/\/$/, ''), token: token || '' };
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
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'GOJO could not complete that request.');
  if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('The AI server returned an empty response.');
  return data.reply.trim();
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
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'GOJO could not create a plan.');
  if (!data.plan || !Array.isArray(data.plan.workstreams)) throw new Error('The planning service returned an invalid plan.');
  return data.plan as GojoPlan;
}
