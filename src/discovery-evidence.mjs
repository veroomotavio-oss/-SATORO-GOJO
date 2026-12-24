// SATORO GOJO — Slice 2: discovery evidence (pure, no external calls).
//
// Owner checklist scope only: automatic business discovery must present
// evidence before approval, stay zero-capital-first, separate verified
// facts from assumptions, and never label an opportunity "verified"
// without sources plus original-page review. Search snippets are leads,
// not proof of demand, pricing, income, or legal compliance.
//
// This module makes no network, storage, or AI calls. Callers pass in
// opportunities (shape compatible with GojoDiscoveryOpportunity in
// src/gojo-api.ts, plus optional evidence fields) and get back scores,
// validation results, and an approve-to-build gate decision.

export const RESEARCH_STATUS_LABELS = Object.freeze({
  sources_found: 'Sources found — leads attached, original pages still need review',
  partial: 'Partial sources — some options remain hypotheses',
  no_sources: 'No sources — hypothesis only',
  not_configured: 'Live research not configured — hypothesis only',
  unavailable: 'Research provider unavailable — hypothesis only',
  hypothesis: 'Hypothesis only — not verified',
  verified: 'Verified — sources reviewed on original pages',
});

export function researchStatusLabel(status) {
  return RESEARCH_STATUS_LABELS[status] ?? RESEARCH_STATUS_LABELS.hypothesis;
}

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

export function isValidSource(source) {
  if (!source || typeof source !== 'object') return false;
  if (!isNonEmptyString(source.title) || !isNonEmptyString(source.publisher)) return false;
  if (!isNonEmptyString(source.url)) return false;
  try {
    return new URL(source.url).protocol === 'https:';
  } catch {
    return false;
  }
}

function sourceDate(source) {
  for (const key of ['publishedAt', 'retrievedAt']) {
    if (isNonEmptyString(source?.[key])) {
      const t = Date.parse(source[key]);
      if (!Number.isNaN(t)) return t;
    }
  }
  return null;
}

/**
 * Evidence confidence from sources only: count, publisher diversity,
 * and freshness. Excerpts/snippets never raise confidence beyond this.
 * @returns {{score:number, level:string, sourceCount:number,
 *   distinctPublishers:number, freshestAgeDays:number|null, reasons:string[]}}
 */
export function evidenceConfidence(sources, { now = Date.now() } = {}) {
  const valid = Array.isArray(sources) ? sources.filter(isValidSource) : [];
  const reasons = [];
  if (valid.length === 0) {
    return { score: 0, level: 'none', sourceCount: 0, distinctPublishers: 0, freshestAgeDays: null, reasons: ['No valid https sources with title and publisher.'] };
  }
  const publishers = new Set(valid.map((s) => s.publisher.trim().toLocaleLowerCase()));
  const countPoints = valid.length >= 3 ? 35 : valid.length === 2 ? 25 : 15;
  const diversityPoints = Math.min(publishers.size, 3) * 10;
  const dates = valid.map(sourceDate).filter((t) => t !== null);
  let freshestAgeDays = null;
  let freshnessPoints = 0;
  if (dates.length > 0) {
    freshestAgeDays = Math.max(0, Math.floor((now - Math.max(...dates)) / 86_400_000));
    freshnessPoints = freshestAgeDays <= 30 ? 35 : freshestAgeDays <= 90 ? 25 : freshestAgeDays <= 180 ? 15 : freshestAgeDays <= 365 ? 8 : 0;
  } else {
    reasons.push('No source has a parseable publishedAt/retrievedAt date; freshness unproven.');
  }
  if (publishers.size < 2) reasons.push('Only one publisher; diversity unproven.');
  if (valid.length < 2) reasons.push('Only one source; corroboration unproven.');
  let score = countPoints + diversityPoints + freshnessPoints;
  // Caps: one source can never reach medium confidence, and one
  // publisher can never reach high, however fresh the pages are.
  if (valid.length < 2) score = Math.min(score, 49);
  if (publishers.size < 2) score = Math.min(score, 69);
  const level = score >= 75 ? 'high' : score >= 50 ? 'medium' : 'low';
  return { score, level, sourceCount: valid.length, distinctPublishers: publishers.size, freshestAgeDays, reasons };
}

/**
 * Separate verified facts from assumptions. A claim marked "fact" is
 * only kept as a verified fact when it cites at least one valid source
 * URL that is also present in the opportunity's research sources.
 * Everything else — including AI text and search excerpts — is an
 * assumption until reviewed on the original page.
 */
export function separateFactsAndAssumptions(opportunity) {
  const sources = Array.isArray(opportunity?.research?.sources) ? opportunity.research.sources.filter(isValidSource) : [];
  const knownUrls = new Set(sources.map((s) => s.url));
  const verifiedFacts = [];
  const assumptions = [];
  const claims = Array.isArray(opportunity?.claims) ? opportunity.claims : [];
  for (const claim of claims) {
    if (!claim || !isNonEmptyString(claim.text)) continue;
    const cited = (Array.isArray(claim.sourceUrls) ? claim.sourceUrls : []).filter((u) => knownUrls.has(u));
    if (claim.kind === 'fact' && cited.length > 0) {
      verifiedFacts.push({ text: claim.text.trim(), sourceUrls: cited });
    } else if (claim.kind === 'fact') {
      assumptions.push({ text: claim.text.trim(), reason: 'Marked fact but cites no attached valid source; treated as assumption.' });
    } else {
      assumptions.push({ text: claim.text.trim(), reason: 'Assumption — needs source review before it can be stated as fact.' });
    }
  }
  return { verifiedFacts, assumptions };
}

function fieldNote(value) {
  if (isNonEmptyString(value)) return value.trim();
  if (value && typeof value === 'object' && isNonEmptyString(value.note)) return value.note.trim();
  return '';
}

/**
 * Validate the checklist evidence fields: competitors, pricing, demand,
 * risks. Presence is checked here; truth still requires source review.
 */
export function validateOpportunityEvidence(opportunity) {
  const errors = [];
  const warnings = [];
  const o = opportunity && typeof opportunity === 'object' ? opportunity : {};
  for (const key of ['title', 'audience', 'problem', 'idea', 'zeroCapitalPath']) {
    if (!isNonEmptyString(o[key])) errors.push(`Missing required field: ${key}.`);
  }
  if (o.startupCostKes !== undefined && o.startupCostKes !== null) {
    if (typeof o.startupCostKes !== 'number' || !Number.isFinite(o.startupCostKes) || o.startupCostKes < 0) {
      errors.push('startupCostKes must be a finite number >= 0 when provided.');
    }
  } else {
    warnings.push('startupCostKes not provided; capital tier cannot be proven zero-capital.');
  }
  const competitors = Array.isArray(o.competitors) ? o.competitors : [];
  if (competitors.length === 0 || competitors.some((c) => !c || !isNonEmptyString(c.name))) {
    errors.push('competitors must list at least one named competitor/alternative.');
  }
  if (!fieldNote(o.pricing)) errors.push('pricing note is required (what comparable offers charge, or "unknown").');
  if (!fieldNote(o.demand)) errors.push('demand note is required (observed signal, or "unknown").');
  const risks = Array.isArray(o.risks) ? o.risks.filter(isNonEmptyString) : [];
  if (risks.length === 0) errors.push('risks must list at least one risk.');
  const steps = Array.isArray(o.validationSteps) ? o.validationSteps.filter(isNonEmptyString) : [];
  if (steps.length === 0) warnings.push('No validationSteps; first cheap test is undefined.');
  const sources = Array.isArray(o.research?.sources) ? o.research.sources : [];
  if (sources.length > 0 && sources.some((s) => !isValidSource(s))) {
    warnings.push('Some research sources are invalid (need https URL, title, publisher) and were ignored.');
  }
  return { ok: errors.length === 0, errors, warnings };
}

export function capitalTier(startupCostKes) {
  if (typeof startupCostKes !== 'number' || !Number.isFinite(startupCostKes) || startupCostKes < 0) return 'unknown';
  if (startupCostKes === 0) return 'zero';
  if (startupCostKes <= 5_000) return 'low';
  if (startupCostKes <= 20_000) return 'medium';
  return 'high';
}

/**
 * Zero-capital-first score, 0–100. Capital dominates (40), then
 * evidence confidence (30), evidence-field completeness (20), and a
 * concrete validation plan (10). A high score is a ranking aid, not
 * proof the business will work.
 */
export function scoreOpportunity(opportunity, { now = Date.now() } = {}) {
  const o = opportunity && typeof opportunity === 'object' ? opportunity : {};
  const tier = capitalTier(o.startupCostKes);
  const capitalPoints = tier === 'zero' ? 40 : tier === 'low' ? 25 : tier === 'medium' ? 12 : tier === 'unknown' ? 5 : 0;
  const confidence = evidenceConfidence(o.research?.sources, { now });
  const evidencePoints = Math.round(confidence.score * 0.3);
  const competitors = Array.isArray(o.competitors) && o.competitors.some((c) => c && isNonEmptyString(c.name));
  const completenessPoints =
    (competitors ? 5 : 0) + (fieldNote(o.pricing) ? 5 : 0) + (fieldNote(o.demand) ? 5 : 0) +
    (Array.isArray(o.risks) && o.risks.some(isNonEmptyString) ? 5 : 0);
  const steps = Array.isArray(o.validationSteps) ? o.validationSteps.filter(isNonEmptyString).length : 0;
  const validationPoints = steps >= 2 ? 10 : steps === 1 ? 5 : 0;
  return {
    score: capitalPoints + evidencePoints + completenessPoints + validationPoints,
    capitalTier: tier,
    confidence,
    breakdown: { capitalPoints, evidencePoints, completenessPoints, validationPoints },
  };
}

/** Rank opportunities and return the top `limit` (default 3). */
export function rankOpportunities(opportunities, { now = Date.now(), limit = 3 } = {}) {
  const list = Array.isArray(opportunities) ? opportunities : [];
  return list
    .map((opportunity) => ({ opportunity, ...scoreOpportunity(opportunity, { now }) }))
    .sort((a, b) =>
      b.score - a.score ||
      (a.opportunity?.startupCostKes ?? Infinity) - (b.opportunity?.startupCostKes ?? Infinity) ||
      String(a.opportunity?.title ?? '').localeCompare(String(b.opportunity?.title ?? '')))
    .slice(0, Math.max(0, limit))
    .map((entry, i) => ({ rank: i + 1, ...entry }));
}

/**
 * Approve-to-build gate. "verified" approval is impossible without
 * valid, diverse sources, complete competitor/pricing/demand/risk
 * fields, and explicit original-page review. Hypothesis approval is
 * allowed for a cheap test but stays labelled hypothesis-only.
 */
export function approveToBuildGate(opportunity, { mode = 'hypothesis', reviewedOriginalPages = false } = {}) {
  const validation = validateOpportunityEvidence(opportunity);
  const confidence = evidenceConfidence(opportunity?.research?.sources);
  const blockers = [...validation.errors];
  if (mode === 'verified') {
    if (confidence.sourceCount < 2) blockers.push('Verified approval needs at least 2 valid sources.');
    if (confidence.distinctPublishers < 2) blockers.push('Verified approval needs sources from at least 2 publishers.');
    if (confidence.score < 50) blockers.push(`Evidence confidence ${confidence.score}/100 is below the 50 minimum for verified approval.`);
    if (reviewedOriginalPages !== true) blockers.push('Original pages have not been reviewed; snippets alone cannot verify.');
  } else if (mode !== 'hypothesis') {
    blockers.push(`Unknown approval mode: ${String(mode)}.`);
  }
  const allowed = blockers.length === 0;
  return {
    allowed,
    mode,
    status: allowed ? (mode === 'verified' ? 'verified' : 'hypothesis') : 'blocked',
    label: allowed ? researchStatusLabel(mode === 'verified' ? 'verified' : 'hypothesis') : 'Blocked — resolve blockers before building',
    confidence,
    validation,
    blockers,
  };
}
