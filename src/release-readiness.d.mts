export declare function releaseReadiness(input?: { moduleRecords?: Record<string, unknown>; workspace?: Record<string, unknown>; checks?: Record<string, unknown> }): {
  status: string; canMerge: boolean; missingGates: string[]; verifiedConnectionCount: number;
  ownerActions: { id: string; label: string; needsOwner: boolean }[];
  nextActions: { kind: string; label: string; urgent: boolean }[];
  totals: { hotLeads: number; depositPending: number; blockedJobs: number; pendingApprovals: number; openTasks: number; invoiceTotal: number };
  assistant: { name: string; alertVoice: string; alertPhrase: string; alertVoiceLabel: string; wakeWordClaimed: boolean; phoneCallClaimed: boolean };
  claims: { externalActionsExecuted: boolean; integrationsConnected: boolean; revenueVerified: boolean };
};
