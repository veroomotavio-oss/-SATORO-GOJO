export declare const DEFAULT_BUSINESS_ID: string;
export declare const ALL_BUSINESSES_ID: string;
export declare function recordBusinessId(record: Record<string, unknown>): string;
export declare function normalizeBusinessId(businessId?: string | null): string;
export declare function belongsToBusiness(record: Record<string, unknown>, businessId?: string | null): boolean;
export declare function scopeRecords<T extends Record<string, unknown>>(records: T[] | undefined, businessId?: string | null): T[];
export declare function listBusinesses(moduleRecords?: Record<string, unknown>, workspace?: Record<string, unknown>): { id: string; name: string; source: string }[];
export declare function createBusinessRecord(input?: Record<string, unknown>): Record<string, unknown> & { id: string; name: string };
export declare function scopeWorkspace(workspace?: Record<string, any>, businessId?: string | null): Record<string, any>;
