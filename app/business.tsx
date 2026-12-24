import React, { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useWorkspace } from '../src/workspace';
import { Action, Empty, Field, Item, Page, Panel } from '../src/ui';
// @ts-ignore plain mjs modules with tests
import { buildBriefing } from '../src/briefing.mjs';
// @ts-ignore plain mjs modules with tests
import { ALL_BUSINESSES_ID, createBusinessRecord } from '../src/business-scope.mjs';
// @ts-ignore plain mjs modules with tests
import { createLead } from '../src/sales-crm.mjs';
// @ts-ignore plain mjs modules with tests
import { createContentItem } from '../src/marketing.mjs';
// @ts-ignore plain mjs modules with tests
import { AGENTS, createJob } from '../src/workforce.mjs';
// @ts-ignore plain mjs modules with tests
import { createInventoryItem } from '../src/supply-chain.mjs';
// @ts-ignore plain mjs modules with tests
import { createFinanceEntry } from '../src/finance.mjs';

const ACTIVE_KEY = 'satoro-gojo-active-business-v1';
const money = (n: number) => new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);

export default function BusinessScreen() {
  const ws = useWorkspace();
  const [active, setActive] = useState<string>(ws.activeBusinessId || 'all');
  const [businessName, setBusinessName] = useState('');
  const [leadName, setLeadName] = useState('');
  const [contentTitle, setContentTitle] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [agentIndex, setAgentIndex] = useState(0);
  const [product, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [entryTitle, setEntryTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<'Income' | 'Expense'>('Income');
  const [error, setError] = useState('');

  useEffect(() => { AsyncStorage.getItem(ACTIVE_KEY).then((v) => { if (v) setActive(v); }).catch(() => {}); }, []);
  const choose = (id: string) => {
    setActive(id);
    ws.setActiveBusinessId(id);
    AsyncStorage.setItem(ACTIVE_KEY, id).catch(() => {});
  };
  const tagId = active === ALL_BUSINESSES_ID ? 'default' : active;
  const briefing = useMemo(
    () => buildBriefing(
      { projects: ws.projects, tasks: ws.tasks, customers: ws.customers, financeEntries: ws.financeEntries, approvals: ws.approvals, opportunities: ws.opportunities, moduleRecords: ws.moduleRecords },
      { businessId: active },
    ),
    [ws.projects, ws.tasks, ws.customers, ws.financeEntries, ws.approvals, ws.opportunities, ws.moduleRecords, active],
  );
  const guard = (fn: () => void) => { try { setError(''); fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save record.'); } };

  return (
    <Page kicker="MULTI-BUSINESS" title="Business" subtitle="One dashboard per business, real records only. Meta/WhatsApp skipped, Brave pending. Status NOT DONE until verified end to end.">
      <Panel title="BUSINESS SWITCHER">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <View style={{ minWidth: 120, flexGrow: 1 }}><Action label={active === 'all' ? '✓ ALL BUSINESSES' : 'ALL BUSINESSES'} secondary={active !== 'all'} onPress={() => choose('all')} /></View>
          {briefing.businesses.map((b: any) => (
            <View key={b.id} style={{ minWidth: 120, flexGrow: 1 }}>
              <Action label={(active === b.id ? '✓ ' : '') + String(b.name).toUpperCase()} secondary={active !== b.id} onPress={() => choose(b.id)} />
            </View>
          ))}
        </View>
        <Field label="NEW BUSINESS NAME" value={businessName} onChangeText={setBusinessName} placeholder="e.g. Orvanta Clips" />
        <Action label="ADD BUSINESS" onPress={() => guard(() => {
          const record = createBusinessRecord({ name: businessName });
          ws.addModuleRecord('businesses', record);
          setBusinessName('');
          choose(record.id);
        })} />
        <Text style={{ color: '#5D5D5D', fontSize: 9, lineHeight: 14, marginTop: 8 }}>New records below are tagged to {tagId}. Untagged legacy records stay under Default business.</Text>
        {error ? <Text style={{ color: '#B3261E', fontSize: 11, marginTop: 8 }}>{error}</Text> : null}
      </Panel>

      <Panel title="DAILY BRIEFING (REAL RECORDS ONLY)">
        {briefing.lines.map((l: string) => <Item key={l} title={l} detail="Recorded data only. Revenue is not verified profit. No alarms while owner is sleeping." tag="BRIEFING" />)}
        {briefing.attention.length
          ? briefing.attention.map((a: any) => <Item key={a.kind} title={a.label} detail="Owner basic yes/no only where approval is required." tag={a.urgent ? 'URGENT' : 'NEXT'} />)
          : <Empty text="Nothing urgent recorded for this scope." />}
      </Panel>

      <Panel title="FINANCE">
        <Item title={`Income ${money(briefing.finance.summary.income)} · Expenses ${money(briefing.finance.summary.expense)} · Net ${money(briefing.finance.summary.net)}`} detail={`P&L margin ${briefing.finance.profitAndLoss.netMarginPct ?? '—'}% · Invoices outstanding ${money(briefing.finance.invoices.outstanding)} (${briefing.finance.invoices.overdue} overdue) · Google Pay TEST / PayPal / M-Pesa manual until owner details + test payment.`} tag="FINANCE" />
        <Item title="Growth / reinvestment" detail={briefing.growth.lines.join(' ')} tag="RECOMMENDATION" />
        <Field label="ENTRY TITLE" value={entryTitle} onChangeText={setEntryTitle} placeholder="e.g. Client deposit" />
        <Field label="AMOUNT KES" value={amount} onChangeText={setAmount} placeholder="0.00" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Action label={kind === 'Income' ? '✓ INCOME' : 'INCOME'} secondary={kind !== 'Income'} onPress={() => setKind('Income')} /></View>
          <View style={{ flex: 1 }}><Action label={kind === 'Expense' ? '✓ EXPENSE' : 'EXPENSE'} secondary={kind !== 'Expense'} onPress={() => setKind('Expense')} /></View>
        </View>
        <Action label="SAVE FINANCE ENTRY" onPress={() => guard(() => {
          ws.addModuleRecord('financeEntries', createFinanceEntry({ title: entryTitle, amount: Number(amount), kind, businessId: tagId }));
          setEntryTitle(''); setAmount('');
        })} />
      </Panel>

      <Panel title="CRM / SALES">
        <Item title={`Pipeline ${briefing.crm.pipeline.total} · Hot ${briefing.crm.pipeline.hot} · Follow-ups due ${briefing.crm.followUpsDue.length}`} detail={`Conversion lead→won ${briefing.crm.conversion.leadToWonPct ?? '—'}% · Customers ${briefing.crm.customers}. Sending needs owner approval + connected channel.`} tag="CRM" />
        <Field label="LEAD / BUSINESS NAME" value={leadName} onChangeText={setLeadName} placeholder="e.g. Ritz Nail Bar" />
        <Action label="ADD LEAD" onPress={() => guard(() => {
          ws.addModuleRecord('crmLeads', createLead({ name: leadName, businessId: tagId, stage: 'Queued' }) as any);
          setLeadName('');
        })} />
      </Panel>

      <Panel title="MARKETING STUDIO (DRAFTS)">
        <Item title={`Campaigns ${briefing.marketing.campaigns} · Active ${briefing.marketing.activeCampaigns} · Drafts ${briefing.marketing.contentDrafts}`} detail="Drafts only here. Publishing is gated: owner approval + official connected channel. Meta skipped by owner." tag="MARKETING" />
        <Field label="CONTENT TITLE / HOOK" value={contentTitle} onChangeText={setContentTitle} placeholder="e.g. Missed 9pm customer hook" />
        <Action label="SAVE CONTENT DRAFT" onPress={() => guard(() => {
          ws.addModuleRecord('contentDrafts', createContentItem({ title: contentTitle, businessId: tagId, type: 'Video', channel: 'Instagram' }) as any);
          setContentTitle('');
        })} />
      </Panel>

      <Panel title="WORKFORCE">
        <Item title={`Jobs ${briefing.workforce.total} · Due now ${briefing.workforce.dueNow} · Overdue ${briefing.workforce.overdue}`} detail="Jobs are records for the CEO/worker loop. External actions still need owner approval receipts." tag="WORKFORCE" />
        <Field label="JOB TITLE" value={jobTitle} onChangeText={setJobTitle} placeholder="e.g. Research 10 salons with no website" />
        <Action label={'AGENT: ' + AGENTS[agentIndex].name.toUpperCase() + ' (TAP TO CHANGE)'} secondary onPress={() => setAgentIndex((agentIndex + 1) % AGENTS.length)} />
        <Action label="ASSIGN JOB" onPress={() => guard(() => {
          const job = createJob({ agentId: AGENTS[agentIndex].id, title: jobTitle, deliverable: { kind: 'record', title: jobTitle } });
          ws.addModuleRecord('workforceJobs', { ...job, businessId: tagId });
          setJobTitle('');
        })} />
      </Panel>

      <Panel title="SUPPLY / INVENTORY">
        <Item title={`Items ${briefing.supply.inventoryItems} · Low stock ${briefing.supply.lowStock.length} · Value ${money(briefing.supply.inventoryValue.totalValue)}`} detail="No stock purchase without demand proof, fraud checks and owner approval." tag="SUPPLY" />
        <Field label="PRODUCT" value={product} onChangeText={setProduct} placeholder="e.g. 5-in-1 spin scrubber" />
        <Field label="QUANTITY ON HAND" value={quantity} onChangeText={setQuantity} placeholder="0" />
        <Action label="ADD INVENTORY ITEM" onPress={() => guard(() => {
          ws.addModuleRecord('inventory', createInventoryItem({ product, quantityOnHand: Number(quantity || 0), businessId: tagId }) as any);
          setProduct(''); setQuantity('');
        })} />
      </Panel>
    </Page>
  );
}
