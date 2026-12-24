// Autonomous-17 layer (2026-12-24) on top of core23.
// Goal behaviour: GOJO discovers, evaluates, prepares, then asks owner only
// for sensitive/irreversible actions. Preparation is autonomous; spending,
// legal commitments, account changes, publishing/sending and payment claims
// stay gated with evidence. Brave pending => hypothesis-only research.
// Meta/WhatsApp skipped. No external action is performed by this module.
import {
  researchGate, compareOpportunities, createLaunchPlan, generateWebsiteDraft,
  assignWorkforce, operationsTick, marketingCampaignDraft, followUpQueue,
  supportTriage, financialIntelligence, growthPlan, approvalCentre,
  multiBusinessReport, integrationHealth,
} from './core23.mjs';

const arr = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : []);
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);

export const AUTONOMOUS17 = Object.freeze([
  [1, 'Independent Business Discovery', 'partial', 'Continuous queue + zero-capital ranking; live internet blocked on Brave'],
  [2, 'Independent Opportunity Evaluation', 'partial', 'Scoring/ranking/recommendation with estimates; evidence hypothesis-only'],
  [3, 'Autonomous Business Preparation', 'partial', 'Model/name/branding/pricing/website draft/marketing/workforce prepared pre-approval'],
  [4, 'Autonomous Business Creation and Launch', 'partial', 'Approved launch creates project/tasks; publishing/hosting/domain gated'],
  [5, 'Autonomous AI Workforce', 'partial', 'Assign/monitor/reassign logic; worker live, internal jobs only'],
  [6, 'Autonomous Business Operations', 'partial', 'Operations cycle; routine internal proceeds, problems escalated'],
  [7, 'Autonomous Marketing and Sales', 'partial', 'Campaign/lead/follow-up drafts; publishing channels skipped/gated'],
  [8, 'Customer and Order Management', 'partial', 'CRM/orders/support triage; channels skipped, drafts only'],
  [9, 'Financial Management', 'partial', 'Recorded finance + payment evidence gate; owner details/test pending'],
  [10, 'Autonomous Growth and Reinvestment', 'partial', 'Growth plan from recorded net only; spend owner-gated'],
  [11, 'Continuous Internet Intelligence', 'blocked', 'Brave decision pending; sources required, hypothesis-only until then'],
  [12, 'Background Autonomy', 'partial', '15-min worker verified; resume/idempotency rules, job types expanding'],
  [13, 'Owner Command Centre', 'partial', 'Briefing/command summary from real records; APK test pending'],
  [14, 'Owner Approval System', 'partial', 'Routine autonomous, sensitive gated; receipts/signing live'],
  [15, 'Multiple Independent Businesses', 'partial', 'Scoping/switcher/combined report (Batch A)'],
  [16, 'Security and Reliability', 'partial', 'Auth/RLS/audit/backup models; redirect fix + backup drill pending'],
  [17, 'Final Required Behaviour', 'partial', 'Morning briefing generator honest about evidence; end-to-end test pending'],
].map(([id, name, status, evidence]) => Object.freeze({ id, name, status, evidence })));

// 1+11: continuous discovery queue. Without Brave, seeds are hypotheses.
export function discoveryCycle(seeds = [], opts = {}) {
  const gate = researchGate(opts);
  const ranked = compareOpportunities(seeds, opts);
  return {
    status: gate.liveResearch ? 'live_research' : 'hypothesis_only_brave_pending',
    ownerInputRequired: false,
    cadence: 'Background worker cycle; owner not asked for ideas/forms',
    zeroCapitalFirst: ranked.filter((r) => r.zeroCapital).map((r) => r.name),
    opportunities: ranked,
    label: gate.label,
  };
}

// 2: strongest recommendation with why.
export function selectStrongest(seeds = [], opts = {}) {
  const ranked = compareOpportunities(seeds, opts);
  const top = ranked[0] || null;
  if (!top) return { selected: null, reason: 'No opportunities recorded yet; discovery cycle will seed hypotheses.' };
  return {
    selected: top,
    alternatives: ranked.slice(1, 4),
    reason: `Highest score (${top.score}/100): ${top.zeroCapital ? 'zero-capital, ' : ''}estimated monthly profit KES ${top.estimatedMonthlyProfitKes}, recommendation ${top.recommendation}. Evidence: ${top.evidenceStatus}.`,
    ownerDecision: 'Basic yes to launch preparation, or pick an alternative.',
  };
}

// 3: prepare everything before presenting. No approval needed to prepare.
export function prepareBusiness(opportunity = {}, opts = {}) {
  const name = text(opportunity.businessName || opportunity.name) || 'New Business';
  const website = generateWebsiteDraft({ name, tagline: opportunity.tagline, services: opportunity.services, contact: opportunity.contact });
  const campaign = marketingCampaignDraft({ name });
  const workforce = assignWorkforce(
    ['Research', 'Branding', 'Website', 'Sales', 'Marketing', 'Finance', 'Operations']
      .map((role, i) => ({ id: `prep-${i + 1}`, role, title: `${role} for ${name}` })),
  );
  return {
    status: 'prepared_awaiting_owner_basic_yes',
    businessName: name,
    model: text(opportunity.model) || 'Service-first, deposit before build, zero-capital start',
    pricing: opportunity.priceKes ? { priceKes: opportunity.priceKes, depositRule: '50% deposit first' } : { note: 'Price test after demo; no invented prices' },
    branding: { name, note: 'Name/branding draft only; trademark/domain check before public use' },
    websiteDraft: { status: website.status, publishable: website.publishable, needs: website.needs },
    marketing: { status: campaign.status, items: campaign.items.length, publishGate: campaign.publishGate },
    workforce,
    launchPlanPreview: createLaunchPlan(opportunity, { ownerApproved: false }),
    evidence: researchGate(opts),
    spentKes: 0, sentAnything: false, publishedAnything: false,
  };
}

// 4: launch only after owner yes; publishing still evidence-gated.
export function launchBusiness(opportunity = {}, { ownerApproved = false } = {}) {
  const plan = createLaunchPlan(opportunity, { ownerApproved });
  if (!ownerApproved) return { status: plan.status, launched: false, note: plan.note };
  return {
    status: 'launch_tasks_queued', launched: false,
    project: { name: text(opportunity.name) || 'Business', tasks: plan.tasks },
    gates: plan.gates,
    note: 'Business is launched only when website/channel/payment evidence is verified live; tasks queued is not launched.',
  };
}

// 5: monitor + reassign failed/blocked work.
export function workforceCycle(jobs = []) {
  const rows = arr(jobs);
  const failed = rows.filter((j) => j.status === 'Failed');
  const reassigned = assignWorkforce(failed.map((j) => ({ id: j.id, role: j.role, title: j.title || 'Retry', retryOf: j.id })));
  return {
    total: rows.length,
    done: rows.filter((j) => j.status === 'Done').length,
    running: rows.filter((j) => j.status === 'Running').length,
    failed: failed.length,
    reassigned,
    verifyRule: 'Done requires evidence record; failed retries need idempotency key, never repeat completed steps.',
  };
}

// 6+12: operations/background cycle.
export function operationsCycle(state = {}, opts = {}) {
  const tick = operationsTick(state, opts);
  return {
    ...tick,
    background: 'Worker every 15 minutes (GitHub Actions, best-effort, green tick verified)',
    resumeRule: 'Expired leases recovered; completed steps never repeat.',
    notifyOwnerOnlyFor: ['approvals', 'money', 'failures', 'irreversible external actions'],
    noAlarmWhileSleeping: true,
  };
}

// 7+8: marketing/sales/customer cycle (drafts until channels connected).
export function customerSalesCycle(state = {}, opts = {}) {
  return {
    followUpsDue: followUpQueue(state.leads || [], opts),
    campaign: marketingCampaignDraft({ name: state.businessName }),
    support: arr(state.messages).map((m) => ({ id: m.id, ...supportTriage(m.text || '') })),
    gates: 'Meta/WhatsApp skipped: drafts only. Approved outreach pattern + platform limits when sent via connected tools.',
  };
}

// 9+10: finance + growth.
export function financeGrowthCycle(entries = []) {
  const fin = financialIntelligence(entries);
  return { finance: fin, growth: growthPlan({ net: fin.net }), spendGate: 'Owner approval before any spend/reinvestment.' };
}

// 13+17: command centre / morning briefing, honest about evidence.
export function commandCentre(state = {}, opts = {}) {
  const discovery = discoveryCycle(state.opportunities || [], opts);
  const pick = selectStrongest(state.opportunities || [], opts);
  const prepared = pick.selected ? prepareBusiness({ name: pick.selected.name, priceKes: state.priceKes }, opts) : null;
  const fin = financialIntelligence(state.financeEntries || []);
  const approvals = approvalCentre(state.approvals || []);
  const workforce = workforceCycle(state.jobs || []);
  const lines = [
    `Good morning, Sir. I evaluated ${discovery.opportunities.length} opportunit${discovery.opportunities.length === 1 ? 'y' : 'ies'} (${discovery.status}).`,
    pick.selected ? `Strongest: ${pick.selected.name}. ${pick.reason}` : pick.reason,
    prepared ? `Prepared before asking you: model, pricing rule, website draft, marketing draft, workforce tasks. Spent KES 0, sent nothing, published nothing.` : 'Nothing prepared yet.',
    `Recorded income ${fin.income}, expenses ${fin.expense}, net ${fin.net} (manual records, not bank-verified).`,
    `${approvals.length} approval(s) waiting. Workers: ${workforce.done} done, ${workforce.running} running, ${workforce.failed} failed.`,
    'Your basic yes launches the prepared business; routine work continues without you.',
  ];
  return { status: 'NOT DONE', lines, discovery, pick, prepared, finance: fin, approvals, workforce, integrations: integrationHealth(state.integrations || []).integrations, autonomous17: AUTONOMOUS17 };
}

// 14: approval policy — routine autonomous, sensitive gated.
export function approvalPolicy(action = {}) {
  const sensitive = ['spend', 'purchase', 'legal', 'registration', 'account_change', 'payment', 'refund', 'publish', 'external_send', 'delete'];
  const kind = text(action.kind).toLowerCase();
  const needsOwner = sensitive.includes(kind);
  return {
    kind: kind || 'routine',
    autonomous: !needsOwner,
    needsOwnerBasicYes: needsOwner,
    rule: needsOwner
      ? 'Sensitive/irreversible: owner basic yes first, evidence after, audit record always.'
      : 'Routine research/preparation/internal work: GOJO proceeds, reports in briefing.',
  };
}

// 15: portfolio.
export function portfolioCycle(businesses = []) {
  const report = multiBusinessReport(businesses);
  return { ...report, rule: 'Each business scoped separately; combined report from recorded data only.' };
}

// 16: reliability / duplicate prevention check.
export function reliabilityCheck(records = []) {
  const seen = new Map(); const duplicates = [];
  for (const r of arr(records)) {
    const key = text(r.idempotencyKey || r.id);
    if (!key) continue;
    if (seen.has(key)) duplicates.push(key); else seen.set(key, true);
  }
  return {
    records: arr(records).length, duplicates,
    safe: duplicates.length === 0,
    pending: ['Supabase Auth redirect fix', 'Backup/restore drill evidence', 'APK + TECNO KI5q test'],
    rule: 'Duplicate idempotency keys block execution; verify external success before reporting done.',
  };
}
