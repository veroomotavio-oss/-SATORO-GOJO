export type TaskStatus = 'Pending' | 'In Progress' | 'Blocked' | 'Completed';
export type TaskPriority = 'Low' | 'Medium' | 'High';
export interface Assignee { type: 'ai' | 'human' | 'unassigned'; id: string | null; label: string }
export interface DeliverableMeta {
  id: string; name: string; kind: string; uri: string | null;
  mimeType: string | null; sizeBytes: number | null;
  addedAt: string; addedBy: string; storageState: 'referenced' | 'metadata_only';
}
export interface ActivityEntry { at: string; actor: string; event: string; detail: string }
/** Legacy workspace Task shape (src/workspace.tsx) — unchanged. */
export interface LegacyTask {
  id: string; title: string; projectId: string;
  priority: TaskPriority; done: boolean; createdAt: string;
}
export interface ProjectTask extends LegacyTask {
  status: TaskStatus; assignee: Assignee; dueAt: string | null;
  milestoneId: string | null; dependsOn: string[];
  deliverables: DeliverableMeta[]; activity: ActivityEntry[];
  completedAt: string | null;
}
export interface Milestone {
  id: string; projectId: string; title: string;
  dueAt: string | null; createdAt: string;
}
export interface TaskOptions {
  now?: string; id?: string; actor?: string;
  tasks?: ProjectTask[]; idFactory?: (prefix: string) => string;
}
export declare const TASK_STATUSES: readonly TaskStatus[];
export declare const TASK_PRIORITIES: readonly TaskPriority[];
export declare function createTask(input: {
  id?: string; title: string; projectId: string; priority?: TaskPriority;
  status?: TaskStatus; assignee?: Assignee; dueAt?: string | null;
  milestoneId?: string | null; dependsOn?: string[];
}, options?: TaskOptions): ProjectTask;
export declare function fromLegacyTask(legacy: LegacyTask & Partial<ProjectTask>, options?: TaskOptions): ProjectTask;
export declare function toLegacyTask(task: LegacyTask & Partial<ProjectTask>): LegacyTask;
export declare function blockedBy(task: ProjectTask, tasks: ProjectTask[]): Array<{ id: string; reason: string; status?: string }>;
export declare function isBlocked(task: ProjectTask, tasks: ProjectTask[]): boolean;
export declare function readyTasks(tasks: ProjectTask[]): ProjectTask[];
export declare function transitionTask(task: ProjectTask, nextStatus: TaskStatus, options?: TaskOptions): ProjectTask;
export declare function assignTask(task: ProjectTask, assignee: Assignee | null, options?: TaskOptions): ProjectTask;
export declare function setDueDate(task: ProjectTask, dueAt: string | null, options?: TaskOptions): ProjectTask;
export declare function setPriority(task: ProjectTask, priority: TaskPriority, options?: TaskOptions): ProjectTask;
export declare function setMilestone(task: ProjectTask, milestoneId: string | null, options?: TaskOptions): ProjectTask;
export declare function findDependencyCycle(tasks: ProjectTask[]): string[] | null;
export declare function addDependency(tasks: ProjectTask[], taskId: string, dependsOnId: string, options?: TaskOptions): ProjectTask[];
export declare function removeDependency(tasks: ProjectTask[], taskId: string, dependsOnId: string, options?: TaskOptions): ProjectTask[];
export declare function addDeliverable(task: ProjectTask, deliverable: {
  id?: string; name: string; kind?: string; uri?: string; mimeType?: string; sizeBytes?: number | null;
}, options?: TaskOptions): ProjectTask;
export declare function logActivity(task: ProjectTask, event: string, detail: string, options?: TaskOptions): ProjectTask;
export declare function isOverdue(task: ProjectTask, now?: string): boolean;
export declare function overdueTasks(tasks: ProjectTask[], now?: string): ProjectTask[];
export declare function dueSoonTasks(tasks: ProjectTask[], now?: string, withinHours?: number): ProjectTask[];
export declare function createMilestone(input: {
  id?: string; projectId: string; title: string; dueAt?: string | null;
}, options?: TaskOptions): Milestone;
export declare function milestoneProgress(tasks: ProjectTask[], milestoneId: string): {
  milestoneId: string; total: number; completed: number; percent: number;
};
export declare function projectProgress(tasks: ProjectTask[], projectId: string, now?: string): {
  projectId: string; total: number; byStatus: Record<TaskStatus, number>;
  completed: number; percent: number; overdue: number; blocked: number;
};
