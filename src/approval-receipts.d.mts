export declare function payloadHash(action: string, payload: unknown): string;
export declare class ApprovalReceiptStore {
  constructor(opts?: { secret?: string | null; now?: () => number });
  request(input: { action: string; payload: unknown; requesterId: string; ownerId: string; ttlMs?: number }): Record<string, unknown>;
  decide(id: string, input: { byId: string; approve: boolean }): Record<string, unknown>;
  consume(id: string, input: { action: string; payload: unknown }): { ok: boolean; reason?: string; receiptId?: string; action?: string };
}
export declare const APPROVAL_RECEIPTS_TABLE_SQL: string;
