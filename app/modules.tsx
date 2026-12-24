import React, { useMemo } from 'react';
import { useWorkspace } from '../src/workspace';
import { Empty, Item, Page, Panel } from '../src/ui';
import { summarizeModules } from '../src/module-wiring.mjs';
import { releaseReadiness } from '../src/release-readiness.mjs';
import { briefingReport } from '../src/owner-batch.mjs';
import { megaSummary, platformBudget } from '../src/mega-batch.mjs';

export default function ModulesScreen() {
  const ws = useWorkspace();
  const summary = useMemo(
    () => summarizeModules(ws.moduleRecords, { approvals: ws.approvals, tasks: ws.tasks }),
    [ws.moduleRecords, ws.approvals, ws.tasks],
  );
  const readiness = useMemo(
    () => releaseReadiness({ moduleRecords: ws.moduleRecords, workspace: { approvals: ws.approvals, tasks: ws.tasks }, checks: { supabaseCloudConfigured: ws.cloudStatus === 'synced' } }),
    [ws.moduleRecords, ws.approvals, ws.tasks, ws.cloudStatus],
  );
  const briefing = useMemo(
    () => briefingReport(ws.moduleRecords, { approvals: ws.approvals, tasks: ws.tasks }),
    [ws.moduleRecords, ws.approvals, ws.tasks],
  );
  return (
    <Page kicker="SATORO MODULES" title="Modules" subtitle="CRM, finance, marketing, supply, workforce and operations wired into one real-data view. Status NOT DONE until verified end to end.">
      <Panel title="RELEASE READINESS">
        <Item title={'Status: ' + readiness.status.replace('_', ' ')} detail={readiness.missingGates.length ? 'Missing gates: ' + readiness.missingGates.join(', ') + '. DONE only when every gate is verified true.' : 'All gates verified.'} tag={readiness.canMerge ? 'CAN MERGE' : 'NOT DONE'} />
        {readiness.ownerActions.map((a) => <Item key={a.id} title={a.label} detail="Owner basic action required. No secret is ever sent in chat." tag="OWNER" />)}
      </Panel>
      <Panel title="BRIEFING (REAL RECORDS ONLY)">
        {briefing.lines.map((l) => <Item key={l} title={l} detail="Recorded data only. Revenue is not claimed until verified. No alarms while owner is sleeping." tag="BRIEFING" />)}
        <Item title={briefing.closing} detail="Basic yes/no approvals only. Nothing is sent, posted or spent from this screen." tag="SATORO" />
      </Panel>
      <Panel title="NEXT ACTIONS">
        {summary.nextActions.length
          ? summary.nextActions.map((a) => <Item key={a.kind + a.label} title={a.label} detail="Owner basic yes/no only where approval is required. No external action is executed from this screen." tag={a.urgent ? 'URGENT' : 'NEXT'} />)
          : <Empty text="Nothing urgent recorded." />}
      </Panel>
      <Panel title="TOTALS (REAL RECORDS ONLY)">
        <Item title="Hot leads / deposits pending" detail={summary.totals.hotLeads + ' hot · ' + summary.totals.depositPending + ' deposit pending'} tag="CRM" />
        <Item title="Invoice total recorded" detail={summary.totals.invoiceTotal.toFixed(2) + ' (recorded invoices only, not verified revenue)'} tag="FINANCE" />
        <Item title="Blocked jobs / pending approvals / open tasks" detail={summary.totals.blockedJobs + ' blocked · ' + summary.totals.pendingApprovals + ' approvals · ' + summary.totals.openTasks + ' open tasks'} tag="OPS" />
      </Panel>
      <Panel title="MODULE COLLECTIONS">
        {summary.modules.map((m) => (
          <Item key={m.id} title={m.label} detail={'Slice ' + m.slice + ' · ' + m.count + ' records' + (m.hasData ? ' · ' + Object.entries(m.byStatus).map(([k, v]) => k + ': ' + v).join(', ') : ' · empty, add records to activate')} tag={m.hasData ? 'HAS DATA' : 'EMPTY'} />
        ))}
      </Panel>
      <Panel title="MEGA BATCH GUARDS">
        <Item title={"Guards: " + megaSummary().modules + " modules"} detail="Idempotency, validation, deposit split, calendar, follow-up, compliance, reorder, invoice aging, CRM dedupe, permissions, offline queue, fraud/cost guards. Pure logic only; nothing sent, posted or spent." tag="NOT DONE" />
        <Item title="Platform limits today" detail={"DM remaining " + platformBudget({}).dmRemaining + " · follows remaining " + platformBudget({}).followsRemaining + " (observed limits, no bypass)"} tag="LIMITS" />
      </Panel>
      <Panel title="ASSISTANT">
        <Item title={summary.assistant.name} detail={'Alert voice: ' + summary.assistant.alertVoiceLabel + '. Wake word and real phone call are not claimed until device/service tested.'} tag="IDENTITY" />
      </Panel>
    </Page>
  );
}
