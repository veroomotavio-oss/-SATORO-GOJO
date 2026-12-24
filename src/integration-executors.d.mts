export interface ExecutorSpec {
  providerId: string; label: string; officialRoute: string;
  approvalCategory: string; officialOnly: true;
  actions: readonly string[]; status: string;
}
export const EXECUTOR_SPECS: readonly ExecutorSpec[];
export const EXECUTOR_PROVIDER_IDS: readonly string[];
export function getExecutorSpec(providerId: string): ExecutorSpec | null;
export function validateExecutorPayload(
  providerId: string, action: string, payload: unknown,
): { ok: boolean; errors: string[] };
export function deriveIdempotencyKey(
  providerId: string, action: string, payload?: Record<string, unknown>, explicitKey?: string | null,
): string;
export function approvalActionFor(
  providerId: string, action: string, payload?: Record<string, unknown>, businessId?: string | null,
): Record<string, unknown>;
export interface ExecutorResult {
  status: string; providerId: string; action: string | null;
  idempotencyKey: string | null; executed: boolean;
  externalEffectConfirmed: boolean; evidenceRef: string | null;
  reason: string; errors?: string[]; retryable?: boolean;
}
export interface IntegrationExecutor {
  providerId: string;
  spec: ExecutorSpec;
  actions: readonly string[];
  connectionState(): string;
  validate(action: string, payload: unknown): { ok: boolean; errors: string[] };
  approvalActionFor(action: string, payload?: Record<string, unknown>, businessId?: string | null): Record<string, unknown>;
  execute(input: {
    action: string; payload?: Record<string, unknown>;
    approvalReceipt?: Record<string, unknown> | null; businessId?: string | null;
    idempotencyKey?: string | null; at?: string;
  }): Promise<ExecutorResult>;
}
export function createIntegrationExecutor(
  providerId: string,
  opts?: {
    connectionRecord?: Record<string, unknown> | null;
    transport?: ((call: { providerId: string; action: string; payload: Record<string, unknown>; idempotencyKey: string }) => Promise<Record<string, unknown>>) | null;
  },
): IntegrationExecutor;
export function createAllExecutors(
  optionsByProvider?: Record<string, { connectionRecord?: Record<string, unknown> | null; transport?: unknown }>,
): Readonly<Record<string, IntegrationExecutor>>;
