// Batch D — creation: launch draft artifact from an approved opportunity.
//
// Closes the audit plan's Batch C (creation) remainder and area 13
// (growth/reinvestment): an owner-approved opportunity becomes a real
// business draft (src/business-builder.mjs) with branding + catalogue
// records, a self-contained DEMO landing-page HTML artifact, readiness
// blockers, and a profit-based growth plan from recorded finance entries
// only. Draft only: nothing is published, hosted, registered, sent or
// spent. Publishing/hosting/domain/checkout stay approval-gated and
// not_connected until the owner approves and live evidence exists.
// Unapproved opportunities are prepared only, awaiting the owner's yes.

import {
  createBusinessDraft, selectBusinessName, updateBranding,
  addCatalogueItem, draftReadiness, slugify,
} from '../src/business-builder.mjs';
import { summarizeEntries, availableFunds, round2 } from '../src/finance.mjs';

export const LAUNCH_JOB_TYPES = Object.freeze(['launch_draft']);

const MAX_CATALOGUE = 12;
const MAX_FINANCE_ENTRIES = 500;
const MAX_HTML_BYTES = 60_000;

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const rows = (v, max) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object').slice(0, max) : []);

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safePalette(palette) {
  if (!Array.isArray(palette)) return [];
  return palette
    .filter((c) => typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.trim()))
    .map((c) => c.trim()).slice(0, 5);
}

function priceLabel(item) {
  if (item.priceMinor === null || item.priceMinor === undefined) return 'Price on enquiry';
  return `${item.currency || 'KES'} ${(item.priceMinor / 100).toLocaleString('en-KE')}`;
}

/** Self-contained demo landing page. No scripts, no external assets, no
 *  fake claims/reviews/stock. Clearly labelled DEMO — not a live site. */
export function renderDemoPage(draft) {
  const name = escapeHtml(draft.selectedName || 'New Business');
  const landing = draft.website?.landing || {};
  const headline = escapeHtml(landing.headline || draft.selectedName || 'Coming soon');
  const sub = escapeHtml(landing.subheadline || '');
  const cta = escapeHtml(landing.callToAction || 'Enquire now');
  const [primary = '#111111', accent = '#f5c518'] = safePalette(draft.branding?.palette);
  const items = (draft.website?.catalogueItems || []).slice(0, MAX_CATALOGUE).map((item) => `
      <article class="card">
        <h3>${escapeHtml(item.name)}</h3>
        ${item.description ? `<p>${escapeHtml(item.description)}</p>` : ''}
        <p class="price">${escapeHtml(priceLabel(item))}</p>
      </article>`).join('');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} — DEMO</title>
<style>
  body{margin:0;font-family:system-ui,sans-serif;background:#fff;color:${primary}}
  header{padding:48px 20px;text-align:center;background:${primary};color:#fff}
  .demo{display:inline-block;background:${accent};color:#111;padding:4px 12px;border-radius:999px;font-weight:700;font-size:13px}
  h1{font-size:32px;margin:16px 0 8px} .sub{opacity:.85;max-width:560px;margin:0 auto}
  main{max-width:880px;margin:0 auto;padding:28px 20px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}
  .card{border:1px solid #e5e5e5;border-radius:14px;padding:18px}
  .price{font-weight:700} .cta{display:inline-block;margin-top:20px;background:${accent};color:#111;
    padding:12px 22px;border-radius:999px;font-weight:700;text-decoration:none}
  footer{padding:24px 20px;text-align:center;color:#666;font-size:14px}
</style></head><body>
<header>
  <span class="demo">DEMO — not a live business yet</span>
  <h1>${headline}</h1>
  ${sub ? `<p class="sub">${sub}</p>` : ''}
  <a class="cta" href="#enquire">${cta}</a>
</header>
<main>
  <h2>What we offer</h2>
  <div class="grid">${items || '<p>Offers coming soon.</p>'}
  </div>
  <h2 id="enquire">Enquire</h2>
  <p>Contact channel to be set by the owner before launch. No payment is taken on this demo page.</p>
</main>
<footer>${name} · Demo prepared by SATORO GOJO · Prices and availability confirmed on enquiry</footer>
</body></html>`;
  if (Buffer.byteLength(html) > MAX_HTML_BYTES) throw new Error('Demo page artifact exceeds size bound');
  return html;
}

/** Profit-based growth/reinvestment plan from RECORDED entries only.
 *  Zero/negative recorded profit => zero-capital actions only, no spend
 *  recommendation. Splits are suggestions; owner approves any spend. */
export function growthPlan(financeEntries, { businessId, currency = 'KES' } = {}) {
  const entries = rows(financeEntries, MAX_FINANCE_ENTRIES)
    .filter((e) => Number.isFinite(Number(e.amount)) && ['Income', 'Expense'].includes(e.kind));
  const summary = summarizeEntries(entries, { businessId, currency });
  const funds = availableFunds(entries, { businessId, currency });
  const profit = summary.net;
  if (profit <= 0) {
    return {
      currency, recordedNet: profit, entryCount: summary.entryCount,
      basedOnRecordedEntriesOnly: true,
      recommendation: 'zero_capital_only',
      allocations: [],
      actions: [
        'No recorded profit yet: keep zero-capital routes (demo first, client deposit first).',
        'Do not buy stock, ads, domains or tools until a client deposit lands.',
        'Record every income/expense entry so the next plan uses real figures.',
      ],
      approvalRequiredForSpend: true, spent: 0,
    };
  }
  const split = [
    ['reserve', 0.3, 'Safety reserve — do not touch for experiments'],
    ['reinvest', 0.4, 'Reinvest in what already produced recorded income'],
    ['owner', 0.2, 'Owner payout'],
    ['experiment', 0.1, 'One small test at a time, deposit-first where possible'],
  ];
  return {
    currency, recordedNet: profit, entryCount: summary.entryCount,
    availableFunds: funds,
    basedOnRecordedEntriesOnly: true,
    recommendation: 'allocate_recorded_profit',
    allocations: split.map(([key, share, note]) => ({
      key, sharePct: share * 100, amount: round2(profit * share), currency, note,
    })),
    actions: [
      'Owner approves each spend before money moves; this plan spends nothing.',
      'Prefer deposit-first offers so growth never depends on owner capital.',
    ],
    approvalRequiredForSpend: true, spent: 0,
  };
}

function sanitizedCatalogue(payload) {
  return rows(payload.catalogue, MAX_CATALOGUE)
    .map((item, i) => ({
      id: text(item.id, 60) || `item-${i + 2}`,
      name: text(item.name, 120),
      description: text(item.description, 400),
      kind: text(item.kind, 40) || 'service_or_product',
      priceMinor: Number.isInteger(item.priceMinor) && item.priceMinor >= 0 ? item.priceMinor : null,
      currency: text(item.currency, 8) || 'KES',
      stock: Number.isInteger(item.stock) && item.stock >= 0 ? item.stock : null,
    }))
    .filter((item) => item.name);
}

/** launch_draft job handler. Requires ownerApproved === true (or an
 *  opportunity already in Approved status); otherwise prepared only. */
export async function launchDraft(job, at) {
  const payload = job?.payload || {};
  const opportunity = payload.opportunity && typeof payload.opportunity === 'object' ? payload.opportunity : {};
  const name = text(payload.businessName || opportunity.businessName || opportunity.name || opportunity.title, 120);
  if (!name) throw new Error('launch_draft requires payload.businessName or payload.opportunity.title');
  const approved = payload.ownerApproved === true || opportunity.ownerApproved === true
    || opportunity.status === 'Approved';
  if (!approved) {
    return {
      ok: true, type: 'launch_draft', at,
      approvalRequired: true, published: false, sent: false, spentKes: 0,
      businessName: name, status: 'awaiting_owner_approval',
      note: 'Not owner-approved: no draft artifact created. Awaiting owner basic yes.',
    };
  }
  const businessId = text(payload.businessId || job?.business_id, 80) || null;
  let draft = createBusinessDraft({
    id: text(opportunity.id, 80) || slugify(name) || 'opportunity',
    title: text(opportunity.title, 160) || name,
    audience: text(opportunity.audience, 300),
    problem: text(opportunity.problem, 500),
    idea: text(opportunity.idea || payload.offer, 500) || name,
    status: 'Approved',
  }, { now: at, id: `business-${slugify(name) || 'draft'}` });
  draft = selectBusinessName(draft, name, { now: at });
  const palette = safePalette(payload.branding?.palette);
  draft = updateBranding(draft, {
    tone: text(payload.branding?.tone, 120),
    logoBrief: text(payload.branding?.logoBrief, 300)
      || `Simple wordmark for ${name}; owner approves final logo before use.`,
    palette: palette.length ? palette : ['#111111', '#f5c518'],
  }, { now: at });
  for (const item of sanitizedCatalogue(payload)) {
    if (draft.website.catalogueItems.some((i) => i.id === item.id)) continue;
    draft = addCatalogueItem(draft, item, { now: at });
  }
  const readiness = draftReadiness(draft);
  const html = renderDemoPage(draft);
  return {
    ok: true, type: 'launch_draft', at,
    approvalRequired: true, published: false, sent: false, spentKes: 0,
    businessId, businessName: name, status: 'draft_ready_for_owner_review',
    draft,
    readiness,
    demoPage: {
      kind: 'html', filename: `${slugify(name) || 'business'}-demo.html`,
      bytes: Buffer.byteLength(html), html,
      label: 'DEMO — not published, no hosting/domain/checkout connected',
    },
    growth: growthPlan(payload.financeEntries, { businessId: businessId || undefined }),
    nextSteps: [
      'Owner reviews demo page, name, branding and catalogue prices.',
      'Owner sets a real contact channel and confirms no fake claims.',
      'Publish/host/domain/checkout only after owner approval + live evidence.',
    ],
    note: 'Draft artifact only. Nothing was published, hosted, sent or spent.',
  };
}

export const LAUNCH_HANDLERS = Object.freeze({ launch_draft: launchDraft });
