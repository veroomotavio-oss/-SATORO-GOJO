// Batch A — wiring: one real-data briefing over the existing domain modules.
// Finance, CRM, marketing, workforce, supply and analytics logic finally feed
// screens and the /api/briefing endpoint from the same code path.
// Real records only. Nothing here sends, publishes, spends or claims an
// integration is connected. Meta/WhatsApp skipped, Brave pending (owner).

import { forecastCashflow, profitAndLoss, summarizeEntries } from './finance.mjs';
import { conversionRates, followUpReminders, pipelineSummary } from './sales-crm.mjs';
import { contentCalendar } from './marketing.mjs';
import { computeBusinessMetrics } from './analytics.mjs';
import { queueStats } from './workforce.mjs';
import { inventoryValue, lowStock } from './supply-chain.mjs';
import { listBusinesses, normalizeBusinessId, scopeWorkspace } from './business-scope.mjs';

const rows = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const round2 = (n) => Math.round(n * 100) / 100;

function invoiceSummary(invoices, atMs) {
  let outstanding = 0;
  let overdue = 0;
  for (const inv of invoices) {
    const status = String(inv.status || '');
    if (['Paid', 'Cancelled'].includes(status)) continue;
    const balance = Math.max(0, num(inv.total ?? inv.amount) - num(inv.amountPaid));
    outstanding = round2(outstanding + balance);
    const due = Date.parse(inv.dueAt || inv.dueDate || '');
    if (balance > 0 && (status === 'Overdue' || (Number.isFinite(due) && due < atMs))) overdue += 1;
  }
  return { count: invoices.length, outstanding, overdue };
}

function growthRecommendation(netRecorded) {
  // Recommendation only — owner decides, nothing is moved or spent.
  if (!(netRecorded > 0)) {
    return { status: 'no_recorded_profit', lines: ['No recorded net profit yet: keep zero-capital, collect a deposit before spending.'] };
  }
  const reserve = round2(netRecorded * 0.3);
  const reinvest = round2(netRecorded * 0.5);
  const owner = round2(netRecorded - reserve - reinvest);
  return {
    status: 'recommendation_only',
    recordedNet: netRecorded,
    suggestedSplit: { reserve, reinvest, owner },
    lines: [
      `Recorded net ${netRecorded}: suggested reserve ${reserve}, reinvest ${reinvest}, owner ${owner}.`,
      'Reinvest first into the offer that produced the recorded income; owner approval before any spend.',
    ],
  };
}

/**
 * Build the daily briefing for one business (or 'all').
 * workspace: {projects,tasks,customers,financeEntries,approvals,opportunities,moduleRecords}
 */
export function buildBriefing(workspace = {}, { businessId, at } = {}) {
  const scope = normalizeBusinessId(businessId);
  const atIso = typeof at === 'string' && !Number.isNaN(Date.parse(at)) ? at : new Date().toISOString();
  const atMs = Date.parse(atIso);
  const scoped = scopeWorkspace(workspace, scope);
  const mr = scoped.moduleRecords;
  // Finance records live in the cashbook and, when tagged from the Business
  // screen, in moduleRecords.financeEntries. Both are manual records.
  const financeEntries = [...scoped.financeEntries, ...rows(mr.financeEntries)];
  const leads = rows(mr.crmLeads);
  const orders = rows(mr.orders);
  const invoices = rows(mr.invoices);
  const content = rows(mr.contentDrafts);
  const campaigns = rows(mr.campaigns);
  const jobs = rows(mr.workforceJobs);
  const inventory = rows(mr.inventory);

  const finance = {
    summary: summarizeEntries(financeEntries),
    profitAndLoss: profitAndLoss(financeEntries),
    forecast: forecastCashflow(financeEntries),
    invoices: invoiceSummary(invoices, atMs),
  };
  const crm = {
    pipeline: pipelineSummary(leads, atIso),
    conversion: conversionRates(leads),
    followUpsDue: followUpReminders(leads, { at: atIso }),
    customers: scoped.customers.length,
    leadsRecorded: scoped.customers.filter((c) => c.stage === 'Lead').length,
  };
  const marketing = {
    campaigns: campaigns.length,
    activeCampaigns: campaigns.filter((c) => c.status === 'Active').length,
    calendar: contentCalendar(content),
    contentDrafts: content.filter((c) => c.status === 'Draft').length,
  };
  const workforce = queueStats({ jobs, runs: rows(mr.workforceRuns), deliverables: rows(mr.deliverables) }, { now: atIso });
  const supply = {
    suppliers: rows(mr.suppliers).length,
    inventoryItems: inventory.length,
    lowStock: lowStock(inventory),
    inventoryValue: inventoryValue(inventory),
  };
  const metrics = computeBusinessMetrics({ financeEntries, orders, customers: scoped.customers });
  const pendingApprovals = scoped.approvals.filter((a) => a.status === 'Pending');
  const openTasks = scoped.tasks.filter((t) => !t.done);

  const attention = [];
  if (pendingApprovals.length) attention.push({ kind: 'approval', urgent: true, label: `${pendingApprovals.length} approval(s) awaiting owner basic yes/no` });
  if (crm.pipeline.hot) attention.push({ kind: 'hot_lead', urgent: true, label: `${crm.pipeline.hot} hot lead(s): demo/deposit message after approval` });
  if (crm.followUpsDue.length) attention.push({ kind: 'follow_up', urgent: true, label: `${crm.followUpsDue.length} follow-up(s) due` });
  if (finance.invoices.overdue) attention.push({ kind: 'overdue_invoice', urgent: true, label: `${finance.invoices.overdue} overdue invoice(s), outstanding ${finance.invoices.outstanding}` });
  if (supply.lowStock.length) attention.push({ kind: 'low_stock', urgent: false, label: `${supply.lowStock.length} inventory item(s) at/below reorder level` });
  const blocked = jobs.filter((j) => j.status === 'Blocked').length;
  if (blocked) attention.push({ kind: 'blocked_job', urgent: false, label: `${blocked} blocked workforce job(s)` });
  if (openTasks.length) attention.push({ kind: 'open_tasks', urgent: false, label: `${openTasks.length} open task(s)` });

  const lines = [
    `Business scope: ${scope}. Projects ${scoped.projects.length}, open tasks ${openTasks.length}, opportunities ${scoped.opportunities.length}.`,
    `Recorded income ${finance.summary.income}, expenses ${finance.summary.expense}, net ${finance.summary.net} (${finance.summary.currency}, manual records, not verified profit).`,
    `CRM: ${crm.pipeline.total} pipeline lead(s), ${crm.pipeline.hot} hot, ${crm.followUpsDue.length} follow-up(s) due, ${crm.customers} customer record(s).`,
    `Marketing: ${marketing.campaigns} campaign(s), ${marketing.contentDrafts} content draft(s). Publishing needs owner approval + connected channel (Meta skipped).`,
    `Workforce: ${workforce.total} job(s), ${workforce.dueNow} due now, ${workforce.overdue} overdue.`,
    attention.length ? `Attention: ${attention.map((a) => a.label).join('; ')}.` : 'Attention: nothing urgent recorded.',
  ];

  return {
    status: 'NOT_DONE',
    generatedAt: atIso,
    businessId: scope,
    businesses: listBusinesses(workspace.moduleRecords || {}, workspace),
    counts: {
      projects: scoped.projects.length,
      openTasks: openTasks.length,
      opportunities: scoped.opportunities.length,
      customers: scoped.customers.length,
      pendingApprovals: pendingApprovals.length,
      orders: orders.length,
    },
    finance, crm, marketing, workforce, supply, metrics,
    growth: growthRecommendation(finance.summary.net),
    attention,
    lines,
    claims: {
      externalActionsExecuted: false,
      integrationsConnected: false,
      revenueVerified: false,
      metaWhatsApp: 'skipped_by_owner',
      braveResearch: 'pending_owner_decision',
    },
  };
}
