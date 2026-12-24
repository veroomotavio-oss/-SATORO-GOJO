// SATORO GOJO big-batch code-only improvements.
// Pure logic only: no external actions, no spending, no fake execution claims.
export const ASSISTANT = Object.freeze({ name: 'Satoro', alertVoice: 'avocado_v2:isabella', alertPhrase: 'This is Satoro Gojo' });

const arr = v => Array.isArray(v) ? v : [];
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;

export function evaluateReleaseGate(checks = {}) {
  const required = ['ciGreen','supabaseCloudConfigured','liveLoginTested','liveAiTested','twoDeviceSyncTested','workerDeployed','integrationsConnected','apkDeviceTested','ownerMergeYes'];
  const missing = required.filter(k => checks[k] !== true);
  return { status: missing.length ? 'NOT_DONE' : 'DONE', missing, canMerge: checks.ciGreen === true && checks.ownerMergeYes === true };
}

export function ownerActionList(state = {}) {
  const actions = [];
  if (!state.supabaseCloudConfigured) actions.push({ id:'supabase-render-env', label:'Set Supabase env on Render until cloudConfigured=true', needsOwner:true });
  if (!state.approvalSigningSecretSet) actions.push({ id:'approval-signing-secret', label:'Set APPROVAL_SIGNING_SECRET in Render env only (never chat)', needsOwner:true });
  if (!state.liveLoginTested) actions.push({ id:'live-login-ai-test', label:'Test signup, login and one real AI request in app', needsOwner:true });
  if (!state.apkDeviceTested) actions.push({ id:'apk-tecno-test', label:'Build APK via Expo/EAS and test on TECNO SPARK 10', needsOwner:true });
  if (!state.integrationsConnected) actions.push({ id:'official-integrations', label:'Connect official Meta/WhatsApp/payment accounts when ready', needsOwner:true });
  return actions;
}

export function costGuard({ budgetKes = 0, spentKes = 0, proposedKes = 0, ownerApproved = false } = {}) {
  const remaining = num(budgetKes) - num(spentKes);
  if (num(proposedKes) <= 0) return { allowed:true, reason:'zero_capital', remaining };
  if (!ownerApproved) return { allowed:false, reason:'owner_approval_required', remaining };
  if (num(proposedKes) > remaining) return { allowed:false, reason:'over_budget', remaining };
  return { allowed:true, reason:'within_approved_budget', remaining: remaining - num(proposedKes) };
}

export function fraudCheck(input = {}) {
  const flags = [];
  if (input.asksPaymentBeforeProof) flags.push('payment_before_proof');
  if (input.guaranteesIncome) flags.push('guaranteed_income_claim');
  if (input.noWrittenTerms) flags.push('no_written_terms');
  if (input.pressureDeadline) flags.push('pressure_deadline');
  if (input.unverifiedIdentity) flags.push('unverified_identity');
  return { risk: flags.length >= 3 ? 'high' : flags.length ? 'medium' : 'low', flags, proceed: flags.length === 0 };
}

export function notificationPlan(event = {}) {
  const urgent = ['business_reply','website_lead','approval_needed','payment_interest','trend_alert'].includes(event.type);
  const sleeping = event.sleeping === true || event.quietHours === true;
  return {
    urgent,
    alarm: urgent && !sleeping,
    queuedSilently: urgent && sleeping,
    alarmLabel: urgent ? 'Satoro approval needed' : null,
    voice: ASSISTANT.alertVoice,
    phrase: ASSISTANT.alertPhrase,
    message: urgent ? `${ASSISTANT.alertPhrase}. ${String(event.summary || 'Approval needed.').slice(0,200)}` : null,
    realPhoneCall: false,
    note: 'Alarm + voice note only; real phone call not claimed.'
  };
}

export function offlineSyncPlan(queue = []) {
  const items = arr(queue).filter(i => i && i.id);
  const seen = new Set(); const deduped = [];
  for (const i of items) { if (!seen.has(i.id)) { seen.add(i.id); deduped.push(i); } }
  deduped.sort((a,b) => num(a.priority) - num(b.priority) || String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
  return { order: deduped.map(i => i.id), count: deduped.length, duplicatesRemoved: items.length - deduped.length };
}

export function exportManifest(records = {}) {
  const collections = {};
  let total = 0;
  for (const [k,v] of Object.entries(records || {})) { const c = arr(v).length; collections[k] = c; total += c; }
  return { collections, total, includesSecrets: false, format: 'json', ownerControlled: true };
}

export function dailyBriefing(data = {}) {
  return {
    assistant: ASSISTANT.name,
    revenueVerifiedKes: data.revenueVerified === true ? Math.max(0, num(data.revenueKes)) : null,
    contacted: num(data.contacted), replies: num(data.replies), hotLeads: num(data.hotLeads),
    websiteLeads: num(data.websiteLeads), approvalsPending: num(data.approvalsPending),
    claims: { externalActionsExecuted:false, integrationsConnected:false, revenueVerified: data.revenueVerified === true },
    closing: 'What would you like me to handle first, sir?'
  };
}
