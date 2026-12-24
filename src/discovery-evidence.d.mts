export type ResearchStatus =
  | 'sources_found' | 'partial' | 'no_sources' | 'not_configured'
  | 'unavailable' | 'hypothesis' | 'verified';

export interface EvidenceSource {
  title: string;
  url: string;
  publisher: string;
  excerpt?: string;
  pageAge?: string | null;
  retrievedAt?: string;
  publishedAt?: string;
}

export interface EvidenceClaim {
  text: string;
  kind: 'fact' | 'assumption';
  sourceUrls?: string[];
}

export interface DiscoveryOpportunityInput {
  title: string;
  audience: string;
  problem: string;
  idea: string;
  startupCost?: string;
  startupCostKes?: number | null;
  zeroCapitalPath: string;
  validationSteps?: string[];
  risks?: string[];
  evidenceNeeded?: string[];
  competitors?: Array<{ name: string; note?: string; sourceUrl?: string }>;
  pricing?: string | { note: string; sourceUrls?: string[] };
  demand?: string | { note: string; sourceUrls?: string[] };
  claims?: EvidenceClaim[];
  research?: {
    status: string;
    provider?: string | null;
    retrievedAt?: string;
    query?: string;
    sources: EvidenceSource[];
    note?: string;
  };
}

export interface EvidenceConfidence {
  score: number;
  level: 'none' | 'low' | 'medium' | 'high';
  sourceCount: number;
  distinctPublishers: number;
  freshestAgeDays: number | null;
  reasons: string[];
}

export declare const RESEARCH_STATUS_LABELS: Readonly<Record<ResearchStatus, string>>;
export declare function researchStatusLabel(status: string): string;
export declare function isValidSource(source: unknown): boolean;
export declare function evidenceConfidence(
  sources: EvidenceSource[] | undefined,
  options?: { now?: number },
): EvidenceConfidence;
export declare function separateFactsAndAssumptions(opportunity: DiscoveryOpportunityInput): {
  verifiedFacts: Array<{ text: string; sourceUrls: string[] }>;
  assumptions: Array<{ text: string; reason: string }>;
};
export declare function validateOpportunityEvidence(opportunity: DiscoveryOpportunityInput): {
  ok: boolean; errors: string[]; warnings: string[];
};
export declare function capitalTier(startupCostKes: unknown): 'zero' | 'low' | 'medium' | 'high' | 'unknown';
export declare function scoreOpportunity(
  opportunity: DiscoveryOpportunityInput,
  options?: { now?: number },
): {
  score: number;
  capitalTier: string;
  confidence: EvidenceConfidence;
  breakdown: { capitalPoints: number; evidencePoints: number; completenessPoints: number; validationPoints: number };
};
export declare function rankOpportunities(
  opportunities: DiscoveryOpportunityInput[],
  options?: { now?: number; limit?: number },
): Array<{ rank: number; opportunity: DiscoveryOpportunityInput; score: number; capitalTier: string; confidence: EvidenceConfidence; breakdown: Record<string, number> }>;
export declare function approveToBuildGate(
  opportunity: DiscoveryOpportunityInput,
  options?: { mode?: 'verified' | 'hypothesis'; reviewedOriginalPages?: boolean },
): {
  allowed: boolean;
  mode: string;
  status: 'verified' | 'hypothesis' | 'blocked';
  label: string;
  confidence: EvidenceConfidence;
  validation: { ok: boolean; errors: string[]; warnings: string[] };
  blockers: string[];
};
