export interface Integration { id: string; label: string; officialRoute: string; approvalCategory: string; officialOnly: true; status: string; secretsStoredHere: false }
export const INTEGRATION_REGISTRY: readonly Integration[];
export function getIntegration(id: string): Integration | null;
export function listIntegrations(connectionRecords?: unknown[]): Array<Integration & { connection: Record<string, unknown> }>;
export function findSecretKeys(value: unknown, path?: string): string[];
export function validateConnectionMetadata(record: unknown): { ok: boolean; errors: string[] };
export function connectionStatus(record: unknown): { state: string; label: string; verified: boolean; verifiedAt?: string };
export const CAPABILITY_SPECS: readonly Array<Record<string, unknown>>;
export function getCapability(id: string): Record<string, unknown> | null;
export function capabilityStatus(id: string, evidence?: Record<string, unknown> | null): Record<string, unknown>;
