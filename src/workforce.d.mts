export type AgentId = 'ceo' | 'research' | 'website' | 'marketing' | 'sales' | 'finance';
export interface Agent {
  id: AgentId; name: string; responsibility: string;
  externalActions: readonly string[];
}
export type JobStatus =
  | 'Queued' | 'Scheduled' | 'Running' | 'RetryScheduled'
  | 'Blocked' | 'Completed' | 'Failed' | 'Cancelled';
export interface Job {
  id: string; agentId: AgentId; owner: AgentId; title: string;
  projectId: string | null; taskId: string | null;
  priority: 'Low' | 'Medium' | 'High'; deadline: string | null;
  deliverableSpec: { kind: string; title: string };
  externalAction: string | null; requiresApproval: boolean;
  status: JobStatus; scheduledFor: string | null;
  attempts: number; maxRetries: number;
  claimedBy: string | null; claimedAt: string | null;
  lastError: string | null; createdAt: string; updatedAt: string;
}
export interface RunRecord {
  id: string; jobId: string; agentId: AgentId; attempt: number;
  outcome: 'claimed' | 'succeeded' | 'failed' | 'retry_scheduled' | 'recovered' | 'cancelled' | 'blocked';
  at: string; detail: string;
}
export interface ApprovalReceipt {
  approvalId: string; action: string; status: 'Approved'; decidedAt?: string;
}
export interface DeliverableRecord {
  id: string; jobId: string; agentId: AgentId;
  projectId: string | null; taskId: string | null;
  kind: string; title: string; body: string; uri: string | null;
  status: 'recorded'; externalEffect: string;
  approvalReceipt: { approvalId: string; action: string; decidedAt: string | null } | null;
  createdAt: string;
}
export interface Queue { jobs: Job[]; runs: RunRecord[]; deliverables: DeliverableRecord[] }
export interface WorkforceOptions {
  now?: string; id?: string; workerId?: string; reason?: string;
  leaseMs?: number; baseBackoffMs?: number; maxBackoffMs?: number;
  idFactory?: (prefix: string) => string;
}
export declare const AGENTS: readonly Agent[];
export declare const JOB_STATUSES: readonly JobStatus[];
export declare function getAgent(agentId: string): Agent;
export declare function createQueue(): Queue;
export declare function createJob(input: {
  id?: string; agentId: AgentId; title: string;
  projectId?: string; taskId?: string;
  priority?: 'Low' | 'Medium' | 'High'; deadline?: string | null;
  deliverable: { kind?: string; title: string };
  externalAction?: string | null; scheduledFor?: string | null; maxRetries?: number;
}, options?: WorkforceOptions): Job;
export declare function enqueueJob(queue: Queue, job: Job, options?: WorkforceOptions): Queue;
export declare function claimNextJob(queue: Queue, options?: WorkforceOptions): { queue: Queue; job: Job | null };
export declare function completeJob(queue: Queue, jobId: string, result: {
  deliverable: { id?: string; kind?: string; title?: string; body?: string; uri?: string };
  approvalReceipt?: ApprovalReceipt;
}, options?: WorkforceOptions): { queue: Queue; deliverable: DeliverableRecord };
export declare function backoffMs(attempt: number, baseMs?: number, capMs?: number): number;
export declare function failJob(queue: Queue, jobId: string, failure: { error: string; retryable?: boolean }, options?: WorkforceOptions): Queue;
export declare function blockJob(queue: Queue, jobId: string, reason: string, options?: WorkforceOptions): Queue;
export declare function unblockJob(queue: Queue, jobId: string, options?: WorkforceOptions): Queue;
export declare function cancelJob(queue: Queue, jobId: string, options?: WorkforceOptions): Queue;
export declare function scheduleJob(queue: Queue, jobId: string, scheduledFor: string | null, options?: WorkforceOptions): Queue;
export declare function recoverStaleJobs(queue: Queue, options?: WorkforceOptions): { queue: Queue; recovered: string[] };
export declare function queueStats(queue: Queue, options?: WorkforceOptions): {
  total: number; byStatus: Record<JobStatus, number>;
  byAgent: Record<AgentId, { open: number; completed: number; failed: number }>;
  dueNow: number; overdue: number; deliverables: number;
  runs: { total: number; succeeded: number; failed: number };
};
export declare function listRuns(queue: Queue, jobId?: string): RunRecord[];
