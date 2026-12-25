export const RESEARCH_REFRESH_HOURS: number;
export const MAX_QUERIES_PER_RUN: number;
export function autonomousQueries(opts?: { at?: Date | string; market?: string; limit?: number }): string[];
export function opportunityQuery(opportunity: any): string;
export function scoreEvidence(opportunity: any, research: any): { score: number; evidenceLevel: string; sourceCount: number; publishers: number; reasons: string[] };
export function rankOpportunities(items: any[]): any[];
export function researchIsStale(researchedAt: string, opts?: { at?: Date | string; refreshHours?: number }): boolean;
export function summariseResearchRun(results: any[], at?: string): any;
