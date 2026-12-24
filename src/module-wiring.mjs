// Wires logic-only checklist modules into one real-data summary for screens.
// Real records only: counts/sums come from moduleRecords + workspace collections.
// Nothing here sends, publishes, spends, or claims an integration is connected.

export const ASSISTANT_IDENTITY = Object.freeze({
  name: 'Satoro',
  alertVoice: 'avocado_v2:isabella',
  alertPhrase: 'This is Satoro Gojo',
  alertVoiceLabel: 'Girl voice, British polished (owner chosen 2026-12-24)',
  wakeWordClaimed: false,
  phoneCallClaimed: false,
});

export const MODULE_COLLECTIONS = Object.freeze([
  { id: 'crmLeads', label: 'Sales / CRM leads', slice: 6 },
  { id: 'orders', label: 'Orders', slice: 6 },
  { id: 'invoices', label: 'Invoices', slice: 7 },
  { id: 'campaigns', label: 'Marketing campaigns', slice: 8 },
  { id: 'contentDrafts', label: 'Content drafts', slice: 8 },
  { id: 'suppliers', label: 'Suppliers', slice: 9 },
  { id: 'inventory', label: 'Inventory', slice: 9 },
  { id: 'workforceJobs', label: 'AI workforce jobs', slice: 4 },
  { id: 'operationsJobs', label: 'Operations jobs', slice: 11 },
  { id: 'integrationConnections', label: 'Integration connections', slice: 12 },
]);

const rows = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function summarizeModules(moduleRecords = {}, workspace = {}) {
  const modules = MODULE_COLLECTIONS.map((m) => {
    const records = rows(moduleRecords[m.id]);
    const byStatus = {};
    for (const r of records) {
      const s = typeof r.status === 'string' && r.status ? r.status : 'unspecified';
      byStatus[s] = (byStatus[s] || 0) + 1;
    }
    return { ...m, count: records.length, byStatus, hasData: records.length > 0 };
  });
  const hotLeads = rows(moduleRecords.crmLeads).filter((r) => r.status === 'hot' || r.hot === true).length;
  const depositPending = rows(moduleRecords.crmLeads).filter((r) => r.status === 'deposit_pending').length
    + rows(moduleRecords.invoices).filter((r) => r.status === 'deposit_pending').length;
  const blockedJobs = [...rows(moduleRecords.workforceJobs), ...rows(moduleRecords.operationsJobs)]
    .filter((r) => r.status === 'blocked' || r.status === 'dead_letter').length;
  const pendingApprovals = rows(workspace.approvals).filter((a) => a.status === 'Pending').length;
  const openTasks = rows(workspace.tasks).filter((t) => !t.done).length;
  const invoiceTotal = rows(moduleRecords.invoices).reduce((sum, r) => sum + Math.max(0, num(r.amount)), 0);
  const nextActions = [];
  if (pendingApprovals) nextActions.push({ kind: 'approval', label: pendingApprovals + ' approval(s) awaiting owner basic yes/no', urgent: true });
  if (hotLeads) nextActions.push({ kind: 'hot_lead', label: hotLeads + ' hot lead(s): send demo / deposit message after approval', urgent: true });
  if (depositPending) nextActions.push({ kind: 'deposit', label: depositPending + ' deposit(s) pending: verify payment proof before work', urgent: true });
  if (blockedJobs) nextActions.push({ kind: 'blocked_job', label: blockedJobs + ' blocked/dead-letter job(s) need owner/server action', urgent: false });
  if (!modules.some((m) => m.hasData)) nextActions.push({ kind: 'empty', label: 'No module records yet: add CRM leads, invoices, campaigns, suppliers or jobs to light up this dashboard', urgent: false });
  return {
    status: 'NOT_DONE',
    assistant: ASSISTANT_IDENTITY,
    modules,
    totals: { hotLeads, depositPending, blockedJobs, pendingApprovals, openTasks, invoiceTotal },
    nextActions,
    claims: { externalActionsExecuted: false, integrationsConnected: false, revenueVerified: false },
  };
}
