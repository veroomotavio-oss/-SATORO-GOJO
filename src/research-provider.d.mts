import type { EvidenceSource, EvidenceClaim } from './discovery-evidence.d.mts';

export interface ResearchResult {
  status: 'hypothesis_only' | 'sources_found';
  researchStatus: 'not_configured' | 'unavailable' | 'no_sources' | 'sources_found';
  provider: string | null;
  query: string;
  retrievedAt: string;
  sources: EvidenceSource[];
  facts: Array<{ text: string; sourceUrls: string[] }>;
  assumptions: Array<{ text: string; reason: string }>;
  note: string;
}

export declare const BRAVE_ADAPTER_SPEC: Readonly<{
  id: string;
  provider: string;
  endpoint: string;
  method: string;
  authHeader: string;
  envVarName: string;
  serverSideOnly: boolean;
  mayIncurCharges: boolean;
  ownerApprovalRequiredToEnable: boolean;
  limits: Readonly<{
    maxResultsPerQuery: number; maxQueryChars: number; timeoutMs: number; maxResponseBytes: number;
  }>;
  params: Readonly<Record<string, string>>;
  resultPath: string;
  sourceFields: readonly string[];
  honesty: string;
}>;

export declare function canonicalSourceUrl(rawUrl: string): string | null;
export declare function normaliseBraveResults(
  payload: unknown,
  options?: { retrievedAt?: string; maxResults?: number },
): EvidenceSource[];
export declare function createResearchProvider(options?: {
  /** Server-side only. Omit for hypothesis-only mode. Never returned or logged. */
  apiKey?: string | null;
  getApiKey?: (() => string | null | Promise<string | null>) | null;
  fetchImpl?: ((url: URL, init: Record<string, unknown>) => Promise<unknown>) | null;
  endpoint?: string;
  timeoutMs?: number;
  allowInsecureLocalEndpoint?: boolean;
}): {
  spec: typeof BRAVE_ADAPTER_SPEC;
  status(): Promise<{
    provider: string; configured: boolean;
    mode: 'live_search' | 'hypothesis_only';
    serverSideOnly: boolean; mayIncurCharges: boolean;
  }>;
  search(
    query: string,
    options?: { country?: string; claims?: EvidenceClaim[]; now?: number },
  ): Promise<ResearchResult>;
};
