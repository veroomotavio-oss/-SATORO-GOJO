export type SourceLabel = 'manual' | 'verified' | 'mixed';
export interface BusinessMetrics {
  businessId: string | null; period: { from?: string; to?: string } | null;
  revenue: number; expenses: number; profit: number;
  orders: number; completedOrders: number; orderValue: number;
  leads: number; customers: number; conversionRate: number | null;
  recordCounts: Record<string, number>;
  sourceBreakdown: { manual: number; verified: number };
  sourceLabel: SourceLabel; evidenceRefs: string[]; hasData: boolean;
}
export interface Finding { kind: 'problem' | 'opportunity' | 'missed_target'; code: string; message: string; businessId: string | null; evidenceRefs: string[]; [k: string]: unknown }
export function classifySource(record: unknown): 'manual' | 'verified';
export function computeBusinessMetrics(input?: { businessId?: string; period?: { from?: string; to?: string }; financeEntries?: unknown[]; orders?: unknown[]; customers?: unknown[] }): BusinessMetrics;
export function computeCombinedMetrics(businessInputs?: unknown[]): { perBusiness: BusinessMetrics[]; combined: Omit<BusinessMetrics, 'period' | 'recordCounts'> };
export function detectSignals(input: { metrics: BusinessMetrics; targets?: Record<string, number>; previousMetrics?: BusinessMetrics | null }): Finding[];
export const REPORT_CADENCES: readonly string[];
export function nextReportDue(cadence: string, fromIso?: string): string;
export function buildScheduledReport(input: { cadence?: string; metrics: BusinessMetrics; findings?: Finding[]; generatedAt?: string }): Record<string, unknown>;
