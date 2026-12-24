// Items 4-16 preparation guards. Prep only: nothing here marks a live gate
// done. Each item needs explicit evidence (=== true) plus its owner step.
// Deploy yes is NOT merge yes. No secrets, spend, or external sends.

export const ITEMS_4_16 = [
  { n: 4, key: 'liveLoginTested', title: 'Live signup/login test', owner: 'Sign up + log in on deployed app', evidence: 'session persists after reload' },
  { n: 5, key: 'liveAiTested', title: 'Live AI request test', owner: 'Send one real AI prompt when logged in', evidence: 'real provider reply, no error' },
  { n: 6, key: 'twoDeviceSyncTested', title: 'Two-device sync test', owner: 'Edit on phone, check second device/browser', evidence: 'same workspace, conflict handled' },
  { n: 7, key: 'workerDeployed', title: 'Persistent worker deployment', owner: 'Approve worker host/deploy', evidence: 'heartbeat + job completes' },
  { n: 8, key: 'metaConnected', title: 'Official Meta account', owner: 'Create/connect Meta app, grant permissions', evidence: 'verified official connection record' },
  { n: 9, key: 'whatsappConnected', title: 'Official WhatsApp API', owner: 'Business number + provider approval (paid later)', evidence: 'verified official connection record' },
  { n: 10, key: 'paymentConnected', title: 'Payment account (M-Pesa/gateway)', owner: 'Business payment account + backend secret in host env', evidence: 'verified official connection record' },
  { n: 11, key: 'expoTokenReady', title: 'Expo/EAS token', owner: 'Expo account token in EAS secrets, never chat', evidence: 'eas whoami/build queue accepts' },
  { n: 12, key: 'apkBuilt', title: 'APK build', owner: 'Approve EAS build', evidence: 'APK artifact downloads' },
  { n: 13, key: 'apkDeviceTested', title: 'TECNO SPARK 10 device test', owner: 'Install APK, test voice/login/sync', evidence: 'owner confirms on device' },
  { n: 14, key: 'providerAligned', title: 'AI provider/model alignment', owner: 'Pick provider matching model, set env in Render', evidence: '/health provider+model match' },
  { n: 15, key: 'braveDecided', title: 'Brave research key decision', owner: 'Approve pricing/quota or decline', evidence: 'key in env or hypothesis-only accepted' },
  { n: 16, key: 'ownerMergeYes', title: 'Merge PR #25', owner: 'Explicit merge yes (deploy yes does not count)', evidence: 'CI green + merge yes' },
];

export function items416Plan(checks = {}) {
  const items = ITEMS_4_16.map(it => ({
    ...it,
    done: checks[it.key] === true,
    status: checks[it.key] === true ? 'done' : 'blocked_owner_or_evidence',
  }));
  return {
    items,
    doneCount: items.filter(i => i.done).length,
    total: items.length,
    status: items.every(i => i.done) ? 'DONE' : 'NOT DONE',
    next: items.find(i => !i.done) || null,
  };
}

// Item 14: known mismatch openai + gemini-* must be flagged, never silently fixed.
export function providerAlignment(health = {}) {
  const provider = String(health.aiProvider || '').toLowerCase();
  const model = String(health.aiModel || '').toLowerCase();
  if (!provider || !model) return { aligned: false, issue: 'provider_or_model_missing', fix: 'Check /health after deploy' };
  const gemini = model.includes('gemini');
  const aligned = gemini ? (provider === 'google' || provider === 'gemini') : provider !== 'gemini';
  return aligned
    ? { aligned: true, issue: null, fix: null }
    : { aligned: false, issue: 'provider_model_mismatch', fix: `Set provider env to match model ${health.aiModel} in Render, redeploy with owner yes` };
}

// Item 15: no key or no pricing approval = hypothesis-only, never paid silently.
export function braveDecision({ keyPresent = false, pricingApproved = false } = {}) {
  if (keyPresent === true && pricingApproved === true) return { mode: 'live_research_allowed', spendApproved: true };
  return { mode: 'hypothesis_only', spendApproved: false, fix: 'Owner approves Brave pricing/quota + key in env, or accepts hypothesis-only' };
}

// Item 16: merge needs CI green AND explicit merge yes. Deploy yes != merge yes.
export function mergeReadiness({ ciGreen = false, ownerMergeYes = false, ownerDeployYes = false, mergeable = false } = {}) {
  const ready = ciGreen === true && ownerMergeYes === true && mergeable === true;
  return {
    ready,
    deployYesCountsAsMergeYes: false,
    blockedBy: [
      ciGreen === true ? null : 'ci_not_green',
      mergeable === true ? null : 'not_mergeable',
      ownerMergeYes === true ? null : 'owner_merge_yes_missing',
    ].filter(Boolean),
    note: ownerDeployYes === true && ownerMergeYes !== true ? 'Owner approved deploy only; merge still needs its own yes' : null,
  };
}

// Items 8-10: integration done only with verified official record.
export function integrationGate(record) {
  const ok = !!record && record.status === 'connected' && record.official === true &&
    typeof record.verifiedAt === 'string' && record.verifiedAt.length > 0;
  return { connected: ok, fakeClaimBlocked: !ok };
}

// Items 11-13 chain: APK test cannot be done before build, build before token.
export function apkChain(checks = {}) {
  const token = checks.expoTokenReady === true;
  const built = token && checks.apkBuilt === true;
  const tested = built && checks.apkDeviceTested === true;
  return { token, built, tested, next: !token ? 'expo_token' : !built ? 'apk_build' : !tested ? 'tecno_test' : null };
}
