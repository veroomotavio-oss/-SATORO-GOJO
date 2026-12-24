# Slice 2 — Discovery evidence: integration notes

Module: `src/discovery-evidence.mjs` (+ `.d.mts`, tests in
`src/discovery-evidence.test.mjs`). Pure JS, no external calls, no
new dependencies. Implements owner-checklist discovery rules only:
zero-capital-first top-3 ranking, verified facts vs assumptions,
evidence confidence (source count / freshness / publisher diversity),
competitor/pricing/demand/risk validation, approve-to-build gate,
research status labels. It does not fetch sources, call AI, or prove
demand — snippets remain leads until original pages are reviewed.

## API

- `rankOpportunities(opps, {now, limit=3})` → top 3 with `rank`,
  `score` (0–100), `capitalTier`, `confidence`, `breakdown`.
  Scoring: capital 40 (KES 0 = 40, ≤5k = 25, ≤20k = 12, unknown = 5,
  >20k = 0), evidence confidence ×0.3 (30), competitor/pricing/
  demand/risk completeness (20), validation steps (10).
- `evidenceConfidence(sources, {now})` → score/level from valid https
  sources only (title + publisher required): count ≤35, publisher
  diversity ≤30, freshness of newest `publishedAt`/`retrievedAt` ≤35.
- `separateFactsAndAssumptions(opp)` → claims marked `fact` stay
  verified only if they cite a URL attached in `research.sources`;
  otherwise downgraded to assumptions with a reason.
- `validateOpportunityEvidence(opp)` → `{ok, errors, warnings}`;
  requires title/audience/problem/idea/zeroCapitalPath, ≥1 named
  competitor, pricing note, demand note, ≥1 risk; `startupCostKes`
  must be a finite number ≥ 0 when present.
- `approveToBuildGate(opp, {mode, reviewedOriginalPages})` →
  `verified` mode is blocked unless ≥2 valid sources, ≥2 publishers,
  confidence ≥50, evidence fields complete, **and**
  `reviewedOriginalPages === true`. `hypothesis` mode may pass for a
  cheap test but stays labelled "Hypothesis only — not verified".
- `researchStatusLabel(status)` → labels for the existing
  `sources_found|partial|no_sources|not_configured|unavailable`
  statuses plus `hypothesis`/`verified`; unknown → hypothesis label.

Input shape is compatible with `GojoDiscoveryOpportunity`
(`src/gojo-api.ts`) plus optional `startupCostKes`, `competitors`,
`pricing`, `demand`, `claims`. Existing backend output does not yet
emit those optional fields, so today they must be filled by owner/AI
review before the gate can pass as verified — by design.

## Wiring needed (not done here — shared files untouched)

1. `app/discover.tsx`: after `discoverGojoOpportunities()`, run
   `rankOpportunities(result.opportunities)` for display order/score,
   show `researchStatusLabel(...)` + confidence level per card, and
   list `separateFactsAndAssumptions` output instead of presenting AI
   text as fact.
2. `src/workspace.tsx` `approveOpportunity`: call
   `approveToBuildGate` before creating the project; store gate
   `status`/`label` on the opportunity so hypothesis approvals are
   visibly labelled. (Requires persisting the evidence fields on the
   `Opportunity` type — schema change, owner/coordinator decision.)
3. Backend `/api/discover` (`backend/server.mjs`): optionally emit
   `startupCostKes`, `competitors`, `pricing`, `demand`, `claims`
   from the AI prompt, then validate with
   `validateOpportunityEvidence` before responding; invalid items
   should be returned labelled hypothesis, never silently "fixed".
4. `package.json` test script: add
   `src/discovery-evidence.test.mjs` to the `test` command.

## Still incomplete (honest list)

- **Live research provider**: no Brave (or other) key configured;
  adding one may cost money — owner decision required, no paid API
  without approval. Until then every opportunity is hypothesis-only.
- **Original-page review**: no UI/flow yet for the owner to open each
  source, confirm it supports the claim, and set
  `reviewedOriginalPages`. The gate enforces it; the review UX is
  future work.
- **Evidence fields not generated**: backend discovery does not yet
  produce competitors/pricing/demand/claims/`startupCostKes`, so
  validation will (correctly) block verified approval today.
- **No persistence** of scores/gate status in workspace/Supabase yet.
- Confidence measures source quantity/diversity/freshness only — not
  source quality, demand truth, pricing accuracy, or legal compliance.
