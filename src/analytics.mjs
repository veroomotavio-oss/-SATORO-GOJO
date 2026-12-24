// Slice 10 — intelligence/analytics.
// Pure functions over real records only. Nothing here invents figures:
// every number is summed/counted from records the caller passes in, and
// every record is labelled "manual" unless it carries explicit verified
// evidence. Manual cashbook entries are manual by definition.

const VERIFIED_SOURCES = new Set(['verified', 'payment_provider', 'bank', 'accounting', 'ecommerce', 'pos']);

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v.filter(isRecord) : []);
const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round2 = (n) => Math.round(n * 100) / 100;

/** Label one record's source. Verified requires explicit evidence, never a guess. */
export function classifySource(record) {
  if (!isRecord(record)) return 'manual';
  const source = typeof record.source === 'string' ? record.source.toLowerCase() : '';
  const hasEvidence = typeof record.evidenceRef === 'string' && record.evidenceRef.trim().length > 0;
  if (record.sourceVerified === true && hasEvidence) return 'verified';
  if (VERIFIED_SOURCES.has(source) && hasEvidence) return 'verified';
  return 'manual';
}

function inPeriod(record, period) {
  if (!period) return true;
  const at = Date.parse(record.createdAt ?? record.occurredAt ?? '');
  if (!Number.isFinite(at)) return false;
  if (period.from && at < Date.parse(period.from)) return false;
  if (period.to && at > Date.parse(period.to)) return false;
  return true;
}

const belongs = (record, businessId) =>
  !businessId || record.businessId === businessId || record.businessId == null;

/**
 * Metrics for one business from its real records.
 * financeEntries: existing cashbook shape {id, amount, kind:'Income'|'Expense', createdAt, businessId?}
 * orders: {id, amount?, status?, createdAt, businessId?} — counted, value summed
 *   separately as orderValue so order money is never double-counted as revenue.
 * customers: existing shape {id, stage:'Lead'|'Customer'|'Archived', businessId?}
 */
export function computeBusinessMetrics(input = {}) {
  const businessId = typeof input.businessId === 'string' ? input.businessId : null;
  const period = isRecord(input.period) ? input.period : null;
  const finance = list(input.financeEntries).filter((r) => belongs(r, businessId) && inPeriod(r, period));
  const orders = list(input.orders).filter((r) => belongs(r, businessId) && inPeriod(r, period));
  const customers = list(input.customers).filter((r) => belongs(r, businessId));

  let revenue = 0, expenses = 0, skippedFinance = 0;
  const sourceBreakdown = { manual: 0, verified: 0 };
  const evidenceRefs = [];
  for (const entry of finance) {
    const amount = finite(entry.amount);
    if (amount === null || amount < 0 || (entry.kind !== 'Income' && entry.kind !== 'Expense')) { skippedFinance += 1; continue; }
    if (entry.kind === 'Income') revenue += amount; else expenses += amount;
    sourceBreakdown[classifySource(entry)] += 1;
    if (typeof entry.id === 'string') evidenceRefs.push(entry.id);
  }

  const completedOrders = orders.filter((o) => !o.status || ['completed', 'paid', 'delivered', 'fulfilled'].includes(String(o.status).toLowerCase()));
  const orderValue = completedOrders.reduce((sum, o) => sum + (finite(o.amount) ?? 0), 0);
  for (const o of orders) {
    sourceBreakdown[classifySource(o)] += 1;
    if (typeof o.id === 'string') evidenceRefs.push(o.id);
  }

  const leads = customers.filter((c) => c.stage === 'Lead').length;
  const converted = customers.filter((c) => c.stage === 'Customer').length;
  const pipeline = leads + converted;

  return {
    businessId,
    period,
    revenue: round2(revenue),
    expenses: round2(expenses),
    profit: round2(revenue - expenses),
    orders: orders.length,
    completedOrders: completedOrders.length,
    orderValue: round2(orderValue),
    leads,
    customers: converted,
    conversionRate: pipeline === 0 ? null : round2(converted / pipeline),
    recordCounts: { financeEntries: finance.length, skippedFinanceEntries: skippedFinance, orders: orders.length, customers: customers.length },
    sourceBreakdown,
    // Honest label for the whole metric set.
    sourceLabel: sourceBreakdown.verified > 0 && sourceBreakdown.manual === 0 ? 'verified'
      : sourceBreakdown.verified > 0 ? 'mixed' : 'manual',
    evidenceRefs,
    hasData: finance.length > 0 || orders.length > 0 || customers.length > 0,
  };
}

/** Per-business metrics plus a combined total. Combined is a plain sum of the parts. */
export function computeCombinedMetrics(businessInputs = []) {
  const perBusiness = (Array.isArray(businessInputs) ? businessInputs : []).map(computeBusinessMetrics);
  const sum = (key) => round2(perBusiness.reduce((s, m) => s + (finite(m[key]) ?? 0), 0));
  const leads = perBusiness.reduce((s, m) => s + m.leads, 0);
  const customers = perBusiness.reduce((s, m) => s + m.customers, 0);
  const pipeline = leads + customers;
  const sourceBreakdown = perBusiness.reduce(
    (acc, m) => ({ manual: acc.manual + m.sourceBreakdown.manual, verified: acc.verified + m.sourceBreakdown.verified }),
    { manual: 0, verified: 0 },
  );
  return {
    perBusiness,
    combined: {
      businessId: null,
      revenue: sum('revenue'),
      expenses: sum('expenses'),
      profit: sum('profit'),
      orders: perBusiness.reduce((s, m) => s + m.orders, 0),
      completedOrders: perBusiness.reduce((s, m) => s + m.completedOrders, 0),
      orderValue: sum('orderValue'),
      leads,
      customers,
      conversionRate: pipeline === 0 ? null : round2(customers / pipeline),
      sourceBreakdown,
      sourceLabel: sourceBreakdown.verified > 0 && sourceBreakdown.manual === 0 ? 'verified'
        : sourceBreakdown.verified > 0 ? 'mixed' : 'manual',
      evidenceRefs: [...new Set(perBusiness.flatMap((m) => m.evidenceRefs))],
      hasData: perBusiness.some((m) => m.hasData),
    },
  };
}

/**
 * Problem / opportunity / missed-target detection from computed metrics.
 * Findings cite the metric evidence refs; with no data the only finding is
 * "no data" — the detector never fabricates a trend.
 */
export function detectSignals({ metrics, targets = {}, previousMetrics = null } = {}) {
  if (!isRecord(metrics)) throw new TypeError('detectSignals requires a metrics object');
  const findings = [];
  const refs = Array.isArray(metrics.evidenceRefs) ? metrics.evidenceRefs : [];
  const add = (kind, code, message, detail = {}) => findings.push({ kind, code, message, businessId: metrics.businessId ?? null, evidenceRefs: refs, ...detail });

  if (!metrics.hasData) {
    add('problem', 'no_data', 'No finance, order or customer records yet — metrics cannot be computed from nothing.');
    return findings;
  }
  if (metrics.profit < 0) add('problem', 'negative_profit', `Expenses exceed revenue by ${Math.abs(metrics.profit)} in the recorded period.`);
  if (metrics.revenue > 0 && metrics.expenses > metrics.revenue * 0.9 && metrics.profit >= 0) {
    add('problem', 'thin_margin', 'Expenses consume over 90% of recorded revenue.');
  }
  if (metrics.leads > 0 && metrics.customers === 0) add('problem', 'leads_not_converting', `${metrics.leads} lead(s) recorded and no converted customers.`);
  if (metrics.leads > 0 && metrics.conversionRate !== null && metrics.conversionRate >= 0.5) {
    add('opportunity', 'strong_conversion', `Conversion rate ${metrics.conversionRate} — more leads at this rate would likely convert; lead generation is the lever.`);
  }
  if (metrics.orders > 0 && metrics.completedOrders < metrics.orders) {
    add('problem', 'incomplete_orders', `${metrics.orders - metrics.completedOrders} order(s) not completed/paid.`);
  }
  if (isRecord(previousMetrics) && previousMetrics.hasData) {
    if (metrics.revenue < previousMetrics.revenue) add('problem', 'revenue_down', `Revenue fell from ${previousMetrics.revenue} to ${metrics.revenue} versus the previous period.`);
    if (metrics.revenue > previousMetrics.revenue && metrics.profit > 0) add('opportunity', 'revenue_growing_profitably', `Revenue grew from ${previousMetrics.revenue} to ${metrics.revenue} with positive profit.`);
  }
  for (const key of ['revenue', 'profit', 'orders', 'customers', 'conversionRate']) {
    const target = finite(targets?.[key]);
    if (target === null) continue;
    const actual = finite(metrics[key]);
    if (actual === null) add('missed_target', `target_unmeasurable_${key}`, `Target set for ${key} but there is no data to measure it.`, { target, actual: null });
    else if (actual < target) add('missed_target', `target_missed_${key}`, `${key} is ${actual}, below the target of ${target}.`, { target, actual });
    else add('opportunity', `target_met_${key}`, `${key} reached ${actual}, meeting the target of ${target}.`, { target, actual });
  }
  return findings;
}

export const REPORT_CADENCES = Object.freeze(['daily', 'weekly', 'monthly']);

export function nextReportDue(cadence, fromIso) {
  if (!REPORT_CADENCES.includes(cadence)) throw new TypeError(`Unknown report cadence: ${cadence}`);
  const from = new Date(fromIso ?? Date.now());
  if (Number.isNaN(from.getTime())) throw new TypeError('nextReportDue requires a valid date');
  const next = new Date(from);
  if (cadence === 'daily') next.setUTCDate(next.getUTCDate() + 1);
  if (cadence === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
  if (cadence === 'monthly') next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString();
}

/**
 * Build one scheduled report from already-computed metrics + findings.
 * This only assembles the report record; delivering/scheduling it is the
 * operations layer's job and is not claimed here.
 */
export function buildScheduledReport({ cadence = 'weekly', metrics, findings = [], generatedAt } = {}) {
  if (!REPORT_CADENCES.includes(cadence)) throw new TypeError(`Unknown report cadence: ${cadence}`);
  if (!isRecord(metrics)) throw new TypeError('buildScheduledReport requires metrics');
  const at = generatedAt ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(at))) throw new TypeError('generatedAt must be a valid date');
  const safeFindings = Array.isArray(findings) ? findings.filter(isRecord) : [];
  return {
    kind: 'scheduled_report',
    cadence,
    generatedAt: at,
    nextDueAt: nextReportDue(cadence, at),
    businessId: metrics.businessId ?? null,
    period: metrics.period ?? null,
    headline: {
      revenue: metrics.revenue, expenses: metrics.expenses, profit: metrics.profit,
      orders: metrics.orders, leads: metrics.leads, customers: metrics.customers,
      conversionRate: metrics.conversionRate,
    },
    sourceLabel: metrics.sourceLabel ?? 'manual',
    sourceBreakdown: metrics.sourceBreakdown ?? { manual: 0, verified: 0 },
    findings: safeFindings,
    evidenceRefs: [...new Set([...(metrics.evidenceRefs ?? []), ...safeFindings.flatMap((f) => f.evidenceRefs ?? [])])],
    disclaimer: metrics.sourceLabel === 'verified'
      ? 'Figures come from verified-source records cited in evidenceRefs.'
      : 'Figures include manually recorded entries; treat them as owner-recorded, not independently verified.',
    deliveryStatus: 'not_sent', // assembly only — no delivery is performed or claimed
  };
}
