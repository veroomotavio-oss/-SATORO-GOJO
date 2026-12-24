import React, { useMemo, useState } from 'react';
import { Platform, Text } from 'react-native';
import { useWorkspace } from '../src/workspace';
import { Action, Empty, Field, Item, Page, Panel } from '../src/ui';
import { computeBusinessMetrics, detectSignals } from '../src/analytics.mjs';
import { listIntegrations } from '../src/integrations.mjs';
import { exportWorkspace, validateWorkspaceExport } from '../src/security-backup.mjs';
import { detectCapabilities } from '../src/capabilities.mjs';
import { HARDENING_STATUS, validateWorkspacePayload } from '../src/hardening.mjs';

const SLICES = [
  '1 Verification', '2 Discovery evidence', '3 Business/website/store builder',
  '4 AI workforce', '5 Projects/tasks', '6 Sales/CRM/retention',
  '7 Finance/invoices/reports', '8 Marketing/social/content', '9 Supply/inventory',
  '10 Analytics/dashboard', '11 Operations/automation/approvals/audit',
  '12 Official integrations', '13 Security/reliability/backups', '14 Android APK test',
];

export default function ChecklistScreen() {
  const ws = useWorkspace();
  const [exportText, setExportText] = useState('');
  const [message, setMessage] = useState('');
  const metrics = useMemo(
    () => computeBusinessMetrics({ financeEntries: ws.financeEntries, customers: ws.customers, orders: ws.moduleRecords.orders || [] }),
    [ws.financeEntries, ws.customers, ws.moduleRecords],
  );
  const findings = useMemo(() => detectSignals({ metrics }), [metrics]);
  const integrations = listIntegrations(ws.moduleRecords.integrationConnections || []);
  const pending = ws.approvals.filter((a) => a.status === 'Pending');
  const capabilities = detectCapabilities({ platform: Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web' });
  const completedTasks = ws.tasks.filter((t) => t.done).length;
  const schemaCheck = validateWorkspacePayload({
    opportunities: ws.opportunities, projects: ws.projects, tasks: ws.tasks,
    notes: ws.notes, customers: ws.customers, financeEntries: ws.financeEntries,
    approvals: ws.approvals, moduleRecords: ws.moduleRecords,
  });

  const makeExport = () => {
    const envelope = exportWorkspace({
      opportunities: ws.opportunities, projects: ws.projects, tasks: ws.tasks,
      notes: ws.notes, customers: ws.customers, financeEntries: ws.financeEntries,
      approvals: ws.approvals, moduleRecords: ws.moduleRecords,
    });
    const check = validateWorkspaceExport(envelope);
    setExportText(JSON.stringify(envelope));
    setMessage(check.ok ? 'Export ready below. Copy and store it somewhere you control.' : 'Export failed validation: ' + check.errors.join('; '));
  };

  return (
    <Page kicker="BUSINESS OS CHECKLIST" title="Checklist" subtitle="Owner checklist slices 1–14. Status stays NOT DONE until each item is implemented and verified with real evidence.">
      <Panel title="NEEDS ATTENTION">
        {!ws.ready ? <Empty text="Loading workspace…" /> : null}
        {pending.length ? pending.map((a) => <Item key={a.id} title={a.title} detail={a.description} tag="APPROVAL" />) : <Empty text="No pending approvals." />}
        {findings.map((f, i) => <Item key={i} title={f.kind.replace('_', ' ')} detail={f.message} tag={f.code} />)}
        <Item title="Cloud sync" detail={ws.cloudStatus === 'synced' ? 'Synced to your cloud account.' : 'Not synced. Supabase must be configured on Render and two-device tested (slice 1).'} tag={ws.cloudStatus.toUpperCase()} />
        <Item title="Android APK" detail="Not built or device-tested yet. Owner action: EXPO_TOKEN secret, run manual workflow, install on TECNO (slice 14)." tag="INCOMPLETE" />
      </Panel>
      <Panel title="COMPLETED">
        <Item title="Tasks completed" detail={completedTasks + ' of ' + ws.tasks.length + ' recorded tasks'} tag="REAL DATA" />
        <Item title="Recorded revenue / expenses" detail={metrics.revenue.toFixed(2) + ' / ' + metrics.expenses.toFixed(2) + ' (' + metrics.sourceLabel + ' records only, never invented)'} tag="ANALYTICS" />
      </Panel>
      <Panel title="SLICES 1–14">
        {SLICES.map((s) => <Item key={s} title={s} detail="Logic + tests in repo. See docs/SLICE_01_VERIFICATION.md and slice docs for verified vs incomplete." tag="IN PROGRESS" />)}
      </Panel>
      <Panel title="REVIEW-BLOCKER HARDENING">
        <Item title="Workspace schema" detail={schemaCheck.ok ? 'Current workspace passes schema validation (collections, record shapes, size limits).' : 'Schema problems: ' + schemaCheck.errors.join('; ')} tag={schemaCheck.ok ? 'VALID' : 'INVALID'} />
        {HARDENING_STATUS.implemented.map((s) => <Item key={s} title={s} detail="Implemented in src/hardening.mjs with tests. Server-side enforcement still required where noted." tag="CODE + TESTS" />)}
        {HARDENING_STATUS.stillBlocked.map((s) => <Item key={s} title={s} detail="Blocked on owner/server action. Not claimed done." tag="BLOCKED" />)}
      </Panel>
      <Panel title="MODULE RECORDS (PERSISTED + SYNCED)">
        {Object.keys(ws.moduleRecords).length
          ? Object.entries(ws.moduleRecords).map(([k, v]) => <Item key={k} title={k} detail={v.length + ' records'} />)
          : <Empty text="No module records yet. CRM, finance, marketing, supply, workforce and operations records save here and sync with your workspace." />}
      </Panel>
      <Panel title="OFFICIAL INTEGRATIONS">
        {integrations.map((i) => <Item key={i.id} title={i.label} detail={'Official route: ' + i.officialRoute + '. Never shown connected without verified official connection.'} tag={String(i.connection?.label || i.status).toUpperCase()} />)}
      </Panel>
      <Panel title="VOICE / ALARM / PORTAL CAPABILITIES">
        {capabilities.map((c) => <Item key={c.id} title={c.label} detail={(c.nextOwnerAction || c.label_detail) + ' Delivery is not claimed until device-tested.'} tag={c.state.replace(/_/g, ' ').toUpperCase()} />)}
      </Panel>
      <Panel title="EXPORT / BACKUP">
        <Text style={{ color: '#5D5D5D', fontSize: 11, lineHeight: 17, marginBottom: 10 }}>Owner-controlled export of your workspace JSON with checksum validation. Import/restore stays owner-confirmed; nothing is auto-overwritten.</Text>
        <Action label="CREATE EXPORT" onPress={makeExport} />
        {message ? <Text style={{ color: '#111111', fontSize: 11, marginTop: 10 }}>{message}</Text> : null}
        {exportText ? <Field label="EXPORT JSON" value={exportText} onChangeText={setExportText} placeholder="" multiline /> : null}
      </Panel>
    </Page>
  );
}
