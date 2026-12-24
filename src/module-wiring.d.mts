export declare const ASSISTANT_IDENTITY: Readonly<{ name: string; alertVoice: string; alertPhrase: string; alertVoiceLabel: string; wakeWordClaimed: boolean; phoneCallClaimed: boolean }>;
export declare const MODULE_COLLECTIONS: readonly { id: string; label: string; slice: number }[];
export declare function summarizeModules(moduleRecords?: Record<string, unknown>, workspace?: Record<string, unknown>): {
  status: string;
  assistant: typeof ASSISTANT_IDENTITY;
  modules: { id: string; label: string; slice: number; count: number; byStatus: Record<string, number>; hasData: boolean }[];
  totals: { hotLeads: number; depositPending: number; blockedJobs: number; pendingApprovals: number; openTasks: number; invoiceTotal: number };
  nextActions: { kind: string; label: string; urgent: boolean }[];
  claims: { externalActionsExecuted: boolean; integrationsConnected: boolean; revenueVerified: boolean };
};
