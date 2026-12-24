// Env readiness: names only, never values/secrets. Pure logic.
export const REQUIRED_RENDER_ENV=['SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','APPROVAL_SIGNING_SECRET'];
export function envReadiness(presentNames=[],health={}){
 const present=new Set(presentNames);const missing=REQUIRED_RENDER_ENV.filter(k=>!present.has(k));
 const cloudConfigured=health.cloudConfigured===true;
 return{required:[...REQUIRED_RENDER_ENV],missing,cloudConfigured,
  status:missing.length===0&&cloudConfigured?'READY_FOR_LIVE_TEST':'NOT_DONE',
  nextStep:missing.length?`Owner sets missing env names in Render dashboard only: ${missing.join(', ')} (values never in chat/GitHub), then approves redeploy.`:
   cloudConfigured?'Run live signup/login + two-device sync test.':'Env names present but health cloudConfigured is not true: owner approves redeploy, then recheck /health.',
  deployWithoutOwnerYes:false,secretsInChat:false,secretsInCode:false};}
export function healthInterpretation(health={}){return{
 ok:health.ok===true,aiConfigured:health.aiConfigured===true,
 authenticationConfigured:health.authenticationConfigured===true,
 cloudConfigured:health.cloudConfigured===true,
 providerModelMismatch:health.aiProvider==='openai'&&String(health.aiModel||'').startsWith('gemini'),
 status:health.cloudConfigured===true?'CLOUD_CONFIGURED':'NOT_DONE'};}
