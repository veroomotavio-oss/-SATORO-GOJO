// Release readiness: aggregates real workspace state + owner-verified checks.
// DONE only when every gate is explicitly true. Never infers live verification.
import { evaluateReleaseGate, ownerActionList } from './big-batch.mjs';
import { summarizeModules } from './module-wiring.mjs';

const rows = v => Array.isArray(v) ? v.filter(r => r && typeof r === 'object') : [];

export function releaseReadiness({ moduleRecords = {}, workspace = {}, checks = {} } = {}) {
  const summary = summarizeModules(moduleRecords, workspace);
  const connections = rows(moduleRecords.integrationConnections);
  const verifiedConnections = connections.filter(c =>
    c.status === 'connected' && c.official === true && typeof c.verifiedAt === 'string' && c.verifiedAt);
  const gateChecks = {
    ciGreen: checks.ciGreen === true,
    supabaseCloudConfigured: checks.supabaseCloudConfigured === true,
    liveLoginTested: checks.liveLoginTested === true,
    liveAiTested: checks.liveAiTested === true,
    twoDeviceSyncTested: checks.twoDeviceSyncTested === true,
    workerDeployed: checks.workerDeployed === true,
    // Integrations gate needs BOTH owner-verified check and a verified record.
    integrationsConnected: checks.integrationsConnected === true && verifiedConnections.length > 0,
    apkDeviceTested: checks.apkDeviceTested === true,
    ownerMergeYes: checks.ownerMergeYes === true,
  };
  const gate = evaluateReleaseGate(gateChecks);
  const ownerActions = ownerActionList({
    supabaseCloudConfigured: gateChecks.supabaseCloudConfigured,
    approvalSigningSecretSet: checks.approvalSigningSecretSet === true,
    liveLoginTested: gateChecks.liveLoginTested && gateChecks.liveAiTested,
    apkDeviceTested: gateChecks.apkDeviceTested,
    integrationsConnected: gateChecks.integrationsConnected,
  });
  return {
    status: gate.status,
    canMerge: gate.canMerge,
    missingGates: gate.missing,
    verifiedConnectionCount: verifiedConnections.length,
    ownerActions,
    nextActions: summary.nextActions,
    totals: summary.totals,
    assistant: summary.assistant,
    claims: { externalActionsExecuted: false, integrationsConnected: gateChecks.integrationsConnected, revenueVerified: false },
  };
}
