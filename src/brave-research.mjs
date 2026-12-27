// SATORO GOJO — autonomous live-research logic (pure, tested).
// GOJO picks its own research queries: owner never has to supply ideas.
// Brave web search when a key exists; free GDELT/Wikimedia fallback
// (backend/free-search.mjs) when it does not. Without sources everything
// stays hypothesis_only; fallback evidence is capped at weak_sources.

export const RESEARCH_REFRESH_HOURS = 24;
export const MAX_QUERIES_PER_RUN = 3; // budget guard: ~90/mo daily, inside Brave free credit

const SEED_THEMES = [
  'Kenya small business WhatsApp bookings demand salons clinics car hire',
  'Kenya businesses no website customers online demand 2026',
  'zero capital service business Kenya demand prices competitors',
  'Qatar small business social media marketing demand prices',
  'Kenya short video marketing businesses demand cost',
  'Kenya back to school shopping demand bookshops uniforms',
];

/** Deterministic rotating autonomous queries for a given day (no owner input). */
export function autonomousQueries({ at = new Date(), market = 'Kenya', limit = MAX_QUERIES_PER_RUN } = {}) {
  const day = Math.floor(Date.parse(at) / 86_400_000);
  const start = ((day % SEED_THEMES.length) + SEED_THEMES.length) % SEED_THEMES.length;
  const out = [];
  for (let i = 0; i < Math.min(limit, SEED_THEMES.length); i += 1) {
    out.push(SEED_THEMES[(start + i) % SEED_THEMES.length].replace('Kenya', market));
  }
  return out;
}

export function opportunityQuery(opportunity) {
  return [opportunity?.title, opportunity?.audience, opportunity?.problem, 'market demand competitors prices']
    .filter(Boolean).join(' ').slice(0, 600);
}

const ZERO_CAPITAL_SIGNALS = ['free', 'no upfront', 'commission', 'deposit', 'whatsapp', 'dm', 'preorder', 'pre-order', 'no website', 'manual'];
const DEMAND_SIGNALS = ['demand', 'customers', 'bookings', 'orders', 'price', 'cost', 'kes', 'ksh', 'growth', 'popular', 'sold out', 'waiting'];

/**
 * Evidence score 0-100 from live sources only.
 * No sources => 0 and hypothesis_only, whatever the AI claimed.
 */
export function scoreEvidence(opportunity, research) {
  const sources = Array.isArray(research?.sources) ? research.sources : [];
  if (!sources.length || research?.status !== 'sources_found') {
    return { score: 0, evidenceLevel: 'hypothesis_only', sourceCount: 0, publishers: 0, reasons: ['No live sources; hypothesis only.'] };
  }
  const publishers = new Set(sources.map((s) => s.publisher).filter(Boolean)).size;
  const text = sources.map((s) => `${s.title} ${s.excerpt}`.toLowerCase()).join(' ');
  const demandHits = DEMAND_SIGNALS.filter((w) => text.includes(w)).length;
  const zeroHits = ZERO_CAPITAL_SIGNALS.filter((w) => text.includes(w)).length;
  const zeroCapitalText = `${opportunity?.startupCost || ''} ${opportunity?.zeroCapitalPath || ''}`.toLowerCase();
  const zeroCapital = /0|zero|free|no upfront|deposit/.test(zeroCapitalText);
  let score = Math.min(40, sources.length * 8)
    + Math.min(20, publishers * 5)
    + Math.min(20, demandHits * 4)
    + Math.min(10, zeroHits * 2)
    + (zeroCapital ? 10 : 0);
  // Free fallback (GDELT news + Wikimedia context) is weaker than Brave web
  // search: cap its score and never label it live_sources.
  const freeFallback = research?.mode === 'free_fallback';
  score = Math.min(freeFallback ? 49 : 100, score);
  const reasons = [
    `${sources.length} ${freeFallback ? 'free fallback' : 'live'} source(s) from ${publishers} publisher(s).`,
    demandHits ? `Demand/price signals in sources: ${demandHits}.` : 'No clear demand/price signals in sources.',
    zeroCapital ? 'Zero-capital path stated.' : 'Startup cost not zero; deprioritised.',
    ...(freeFallback ? ['Free fallback evidence is capped: context leads only until Brave or owner validation.'] : []),
  ];
  return { score, evidenceLevel: !freeFallback && score >= 50 ? 'live_sources' : 'weak_sources', sourceCount: sources.length, publishers, reasons };
}

/** Rank: evidence score first, zero-capital breaks ties. Never invents rank without sources. */
export function rankOpportunities(items) {
  return [...items]
    .map((item) => ({ ...item, evidence: item.evidence || scoreEvidence(item, item.research) }))
    .sort((a, b) => b.evidence.score - a.evidence.score)
    .map((item, index) => ({ ...item, rank: index + 1, recommended: index === 0 && item.evidence.score > 0 }));
}

export function researchIsStale(researchedAt, { at = new Date(), refreshHours = RESEARCH_REFRESH_HOURS } = {}) {
  const then = Date.parse(researchedAt || '');
  if (!Number.isFinite(then)) return true;
  return Date.parse(at) - then >= refreshHours * 3_600_000;
}

/** Background discovery run summary from query results (worker-safe, small). */
export function summariseResearchRun(results, at = new Date().toISOString()) {
  const list = Array.isArray(results) ? results : [];
  const withSources = list.filter((r) => r.status === 'sources_found');
  const braveSources = withSources.some((r) => r.mode !== 'free_fallback');
  const mode = braveSources ? 'brave' : withSources.length ? 'free_fallback' : (list[0]?.mode || 'free_fallback');
  return {
    ok: true,
    type: 'discovery',
    at,
    mode,
    queriesRun: list.length,
    queriesWithSources: withSources.length,
    totalSources: withSources.reduce((n, r) => n + (r.sources?.length || 0), 0),
    evidenceLevel: braveSources ? 'live_sources' : withSources.length ? 'weak_sources' : 'hypothesis_only',
    // Links + titles only: Brave terms restrict caching raw results.
    topSources: withSources.flatMap((r) => (r.sources || []).slice(0, 2).map((s) => ({ title: s.title, url: s.url, publisher: s.publisher }))).slice(0, 6),
    note: braveSources
      ? 'Live research refreshed. Owner approval still required before launch/spend/send.'
      : withSources.length
        ? 'Free fallback research refreshed (GDELT/Wikimedia, no card). Weak evidence only; owner approval still required before launch/spend/send.'
        : 'No sources (providers unavailable/throttled, quota, or no results). Hypothesis only; nothing launched.',
  };
}
