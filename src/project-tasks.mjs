// Slice 5 — Task/project management.
//
// Pure state logic over plain task records. Backward compatible with the
// existing workspace Task shape:
//   { id, title, projectId, priority: 'Low'|'Medium'|'High', done, createdAt }
// Extended tasks keep every legacy field (so old screens keep working)
// and add: status, assignee, dueAt, milestoneId, dependsOn, deliverables,
// activity, completedAt. `done` is always derived from status === 'Completed'
// and kept in sync by every function here.
//
// No notifications, no persistence, no network in this module.

const clone = (value) => JSON.parse(JSON.stringify(value));

export const TASK_STATUSES = Object.freeze(['Pending', 'In Progress', 'Blocked', 'Completed']);
export const TASK_PRIORITIES = Object.freeze(['Low', 'Medium', 'High']);

// Allowed status moves. Completed -> Pending is a deliberate reopen.
const TRANSITIONS = Object.freeze({
  Pending: ['In Progress', 'Blocked', 'Completed'],
  'In Progress': ['Pending', 'Blocked', 'Completed'],
  Blocked: ['Pending', 'In Progress'],
  Completed: ['Pending'],
});

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  return value.trim();
}

function optionalIso(value, label) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new TypeError(`${label} must be an ISO date-time string or null`);
  }
  return new Date(value).toISOString();
}

function nowIso(options) {
  return optionalIso(options?.now ?? new Date().toISOString(), 'options.now');
}

let fallbackCounter = 0;
function makeId(options, prefix) {
  if (options?.idFactory) return requireText(String(options.idFactory(prefix)), 'idFactory result');
  if (options?.id) return requireText(options.id, 'options.id');
  fallbackCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
}

function normalizeAssignee(assignee) {
  if (assignee === undefined || assignee === null) {
    return { type: 'unassigned', id: null, label: 'Unassigned' };
  }
  requireObject(assignee, 'assignee');
  if (!['ai', 'human', 'unassigned'].includes(assignee.type)) {
    throw new TypeError("assignee.type must be 'ai', 'human' or 'unassigned'");
  }
  if (assignee.type === 'unassigned') return { type: 'unassigned', id: null, label: 'Unassigned' };
  return {
    type: assignee.type,
    id: requireText(assignee.id, 'assignee.id'),
    label: assignee.label ? requireText(assignee.label, 'assignee.label') : requireText(assignee.id, 'assignee.id'),
  };
}

function normalizePriority(priority) {
  const value = priority ?? 'Medium';
  if (!TASK_PRIORITIES.includes(value)) {
    throw new TypeError(`priority must be one of: ${TASK_PRIORITIES.join(', ')}`);
  }
  return value;
}

function activityEntry(at, actor, event, detail) {
  return { at, actor: actor || 'owner', event, detail };
}

/** Create an extended task. Legacy fields are always present. */
export function createTask(input, options = {}) {
  requireObject(input, 'input');
  const createdAt = nowIso(options);
  const status = input.status ?? 'Pending';
  if (!TASK_STATUSES.includes(status)) {
    throw new TypeError(`status must be one of: ${TASK_STATUSES.join(', ')}`);
  }
  const dependsOn = input.dependsOn ?? [];
  if (!Array.isArray(dependsOn) || dependsOn.some((d) => typeof d !== 'string' || !d.trim())) {
    throw new TypeError('dependsOn must be an array of task id strings');
  }
  const task = {
    id: input.id ? requireText(input.id, 'input.id') : makeId(options, 'task'),
    title: requireText(input.title, 'input.title'),
    projectId: requireText(input.projectId, 'input.projectId'),
    priority: normalizePriority(input.priority),
    done: status === 'Completed',
    createdAt,
    status,
    assignee: normalizeAssignee(input.assignee),
    dueAt: optionalIso(input.dueAt, 'input.dueAt'),
    milestoneId: input.milestoneId ? requireText(input.milestoneId, 'input.milestoneId') : null,
    dependsOn: [...new Set(dependsOn.map((d) => d.trim()))],
    deliverables: [],
    activity: [activityEntry(createdAt, options.actor, 'created', `Task created with status ${status}.`)],
    completedAt: status === 'Completed' ? createdAt : null,
  };
  if (task.dependsOn.includes(task.id)) throw new Error('A task cannot depend on itself.');
  return task;
}

/** Upgrade a legacy { done } task to the extended shape, losslessly. */
export function fromLegacyTask(legacy, options = {}) {
  requireObject(legacy, 'legacy task');
  const createdAt = optionalIso(legacy.createdAt, 'legacy.createdAt') ?? nowIso(options);
  const status = TASK_STATUSES.includes(legacy.status)
    ? legacy.status
    : legacy.done ? 'Completed' : 'Pending';
  return {
    id: requireText(legacy.id, 'legacy.id'),
    title: requireText(legacy.title, 'legacy.title'),
    projectId: requireText(legacy.projectId, 'legacy.projectId'),
    priority: normalizePriority(legacy.priority),
    done: status === 'Completed',
    createdAt,
    status,
    assignee: normalizeAssignee(legacy.assignee),
    dueAt: optionalIso(legacy.dueAt, 'legacy.dueAt'),
    milestoneId: legacy.milestoneId ? requireText(legacy.milestoneId, 'legacy.milestoneId') : null,
    dependsOn: Array.isArray(legacy.dependsOn) ? [...new Set(legacy.dependsOn.filter((d) => typeof d === 'string'))] : [],
    deliverables: Array.isArray(legacy.deliverables) ? clone(legacy.deliverables) : [],
    activity: Array.isArray(legacy.activity) && legacy.activity.length
      ? clone(legacy.activity)
      : [activityEntry(createdAt, 'system', 'migrated', `Migrated from legacy task (done=${Boolean(legacy.done)} -> ${status}).`)],
    completedAt: status === 'Completed' ? (optionalIso(legacy.completedAt, 'legacy.completedAt') ?? createdAt) : null,
  };
}

/** Strip back to the exact legacy shape old screens/storage expect. */
export function toLegacyTask(task) {
  requireObject(task, 'task');
  return {
    id: task.id,
    title: task.title,
    projectId: task.projectId,
    priority: normalizePriority(task.priority),
    done: task.status ? task.status === 'Completed' : Boolean(task.done),
    createdAt: task.createdAt,
  };
}

function indexById(tasks) {
  if (!Array.isArray(tasks)) throw new TypeError('tasks must be an array');
  const map = new Map();
  for (const task of tasks) {
    requireObject(task, 'task');
    requireText(task.id, 'task.id');
    if (map.has(task.id)) throw new Error(`Duplicate task id: ${task.id}`);
    map.set(task.id, task);
  }
  return map;
}

/** Ids of dependencies that are missing or not yet Completed. */
export function blockedBy(task, tasks) {
  requireObject(task, 'task');
  const byId = indexById(tasks);
  const blockers = [];
  for (const depId of task.dependsOn ?? []) {
    const dep = byId.get(depId);
    if (!dep) blockers.push({ id: depId, reason: 'missing' });
    else if ((dep.status ?? (dep.done ? 'Completed' : 'Pending')) !== 'Completed') {
      blockers.push({ id: depId, reason: 'incomplete', status: dep.status ?? 'Pending' });
    }
  }
  return blockers;
}

export function isBlocked(task, tasks) {
  return task.status === 'Blocked' || blockedBy(task, tasks).length > 0;
}

/** Tasks that can start now: Pending, not blocked by dependencies. */
export function readyTasks(tasks) {
  indexById(tasks);
  return tasks.filter(
    (t) => (t.status ?? (t.done ? 'Completed' : 'Pending')) === 'Pending' && blockedBy(t, tasks).length === 0,
  );
}

/**
 * Move a task to a new status. When `tasks` (the full list) is supplied,
 * starting/completing is refused while dependencies are incomplete —
 * the task must be explicitly Blocked instead of silently progressing.
 */
export function transitionTask(task, nextStatus, options = {}) {
  const next = clone(fromLegacyTask(task, options));
  if (!TASK_STATUSES.includes(nextStatus)) {
    throw new TypeError(`status must be one of: ${TASK_STATUSES.join(', ')}`);
  }
  if (next.status === nextStatus) return next;
  if (!TRANSITIONS[next.status].includes(nextStatus)) {
    throw new Error(`Cannot move task from "${next.status}" to "${nextStatus}".`);
  }
  if (options.tasks && (nextStatus === 'In Progress' || nextStatus === 'Completed')) {
    const blockers = blockedBy(next, options.tasks);
    if (blockers.length) {
      throw new Error(
        `Task is blocked by incomplete dependencies: ${blockers.map((b) => b.id).join(', ')}. Complete them first or mark this task Blocked.`,
      );
    }
  }
  const at = nowIso(options);
  const from = next.status;
  next.status = nextStatus;
  next.done = nextStatus === 'Completed';
  next.completedAt = nextStatus === 'Completed' ? at : null;
  next.activity.push(activityEntry(at, options.actor, 'status_changed', `${from} -> ${nextStatus}.`));
  return next;
}

export function assignTask(task, assignee, options = {}) {
  const next = clone(fromLegacyTask(task, options));
  next.assignee = normalizeAssignee(assignee);
  next.activity.push(activityEntry(
    nowIso(options), options.actor, 'assigned',
    next.assignee.type === 'unassigned'
      ? 'Unassigned.'
      : `Assigned to ${next.assignee.label} (${next.assignee.type}).`,
  ));
  return next;
}

export function setDueDate(task, dueAt, options = {}) {
  const next = clone(fromLegacyTask(task, options));
  next.dueAt = optionalIso(dueAt, 'dueAt');
  next.activity.push(activityEntry(
    nowIso(options), options.actor, 'due_changed',
    next.dueAt ? `Due date set to ${next.dueAt}.` : 'Due date cleared.',
  ));
  return next;
}

export function setPriority(task, priority, options = {}) {
  const next = clone(fromLegacyTask(task, options));
  next.priority = normalizePriority(priority);
  next.activity.push(activityEntry(nowIso(options), options.actor, 'priority_changed', `Priority set to ${next.priority}.`));
  return next;
}

export function setMilestone(task, milestoneId, options = {}) {
  const next = clone(fromLegacyTask(task, options));
  next.milestoneId = milestoneId ? requireText(milestoneId, 'milestoneId') : null;
  next.activity.push(activityEntry(
    nowIso(options), options.actor, 'milestone_changed',
    next.milestoneId ? `Milestone set to ${next.milestoneId}.` : 'Milestone cleared.',
  ));
  return next;
}

/** Detect a dependency cycle reachable from `startId` in the given graph. */
export function findDependencyCycle(tasks) {
  const byId = indexById(tasks);
  const visiting = new Set();
  const visited = new Set();
  const stack = [];
  const visit = (id) => {
    if (visited.has(id)) return null;
    if (visiting.has(id)) return [...stack.slice(stack.indexOf(id)), id];
    const task = byId.get(id);
    if (!task) return null; // missing dep is a blocker, not a cycle
    visiting.add(id);
    stack.push(id);
    for (const depId of task.dependsOn ?? []) {
      const cycle = visit(depId);
      if (cycle) return cycle;
    }
    stack.pop();
    visiting.delete(id);
    visited.add(id);
    return null;
  };
  for (const id of byId.keys()) {
    const cycle = visit(id);
    if (cycle) return cycle;
  }
  return null;
}

/**
 * Add `taskId depends on dependsOnId`. Returns a NEW task array.
 * Rejects self-dependencies, unknown ids and any resulting cycle.
 */
export function addDependency(tasks, taskId, dependsOnId, options = {}) {
  const byId = indexById(tasks);
  if (!byId.has(taskId)) throw new Error(`Unknown task: ${taskId}`);
  if (!byId.has(dependsOnId)) throw new Error(`Unknown dependency task: ${dependsOnId}`);
  if (taskId === dependsOnId) throw new Error('A task cannot depend on itself.');
  const next = tasks.map((t) => clone(fromLegacyTask(t, options)));
  const target = next.find((t) => t.id === taskId);
  if (target.dependsOn.includes(dependsOnId)) return next;
  target.dependsOn.push(dependsOnId);
  const cycle = findDependencyCycle(next);
  if (cycle) {
    throw new Error(`Dependency would create a cycle: ${cycle.join(' -> ')}.`);
  }
  target.activity.push(activityEntry(nowIso(options), options.actor, 'dependency_added', `Now depends on ${dependsOnId}.`));
  return next;
}

export function removeDependency(tasks, taskId, dependsOnId, options = {}) {
  const byId = indexById(tasks);
  if (!byId.has(taskId)) throw new Error(`Unknown task: ${taskId}`);
  const next = tasks.map((t) => clone(fromLegacyTask(t, options)));
  const target = next.find((t) => t.id === taskId);
  target.dependsOn = target.dependsOn.filter((d) => d !== dependsOnId);
  target.activity.push(activityEntry(nowIso(options), options.actor, 'dependency_removed', `No longer depends on ${dependsOnId}.`));
  return next;
}

/**
 * Attach deliverable METADATA only (name/kind/uri/size/mime). File storage
 * itself is a separate slice; a uri here is a reference, not proof of upload.
 */
export function addDeliverable(task, deliverable, options = {}) {
  requireObject(deliverable, 'deliverable');
  const next = clone(fromLegacyTask(task, options));
  const entry = {
    id: deliverable.id ? requireText(deliverable.id, 'deliverable.id') : makeId(options, 'deliverable'),
    name: requireText(deliverable.name, 'deliverable.name'),
    kind: deliverable.kind ? requireText(deliverable.kind, 'deliverable.kind') : 'file',
    uri: deliverable.uri ? requireText(deliverable.uri, 'deliverable.uri') : null,
    mimeType: deliverable.mimeType ? requireText(deliverable.mimeType, 'deliverable.mimeType') : null,
    sizeBytes: validateSize(deliverable.sizeBytes),
    addedAt: nowIso(options),
    addedBy: options.actor || 'owner',
    storageState: deliverable.uri ? 'referenced' : 'metadata_only',
  };
  if (next.deliverables.some((d) => d.id === entry.id)) {
    throw new Error(`Deliverable id already exists on this task: ${entry.id}`);
  }
  next.deliverables.push(entry);
  next.activity.push(activityEntry(entry.addedAt, options.actor, 'deliverable_added', `Deliverable recorded: ${entry.name} (${entry.storageState}).`));
  return next;
}

function validateSize(sizeBytes) {
  if (sizeBytes === undefined || sizeBytes === null) return null;
  if (!Number.isInteger(sizeBytes) || sizeBytes < 0) {
    throw new TypeError('sizeBytes must be a non-negative integer or null');
  }
  return sizeBytes;
}

export function logActivity(task, event, detail, options = {}) {
  const next = clone(fromLegacyTask(task, options));
  next.activity.push(activityEntry(
    nowIso(options), options.actor,
    requireText(event, 'event'), requireText(detail, 'detail'),
  ));
  return next;
}

/** Overdue = has a due date in the past and is not Completed. */
export function isOverdue(task, now) {
  const at = optionalIso(now ?? new Date().toISOString(), 'now');
  const status = task.status ?? (task.done ? 'Completed' : 'Pending');
  return Boolean(task.dueAt) && status !== 'Completed' && Date.parse(task.dueAt) < Date.parse(at);
}

export function overdueTasks(tasks, now) {
  indexById(tasks);
  return tasks
    .filter((t) => isOverdue(t, now))
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
}

/** Not overdue yet, due within `withinHours` (default 48). */
export function dueSoonTasks(tasks, now, withinHours = 48) {
  indexById(tasks);
  const at = Date.parse(optionalIso(now ?? new Date().toISOString(), 'now'));
  const horizon = at + withinHours * 3600 * 1000;
  return tasks
    .filter((t) => {
      const status = t.status ?? (t.done ? 'Completed' : 'Pending');
      return t.dueAt && status !== 'Completed' && Date.parse(t.dueAt) >= at && Date.parse(t.dueAt) <= horizon;
    })
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
}

export function createMilestone(input, options = {}) {
  requireObject(input, 'input');
  return {
    id: input.id ? requireText(input.id, 'input.id') : makeId(options, 'milestone'),
    projectId: requireText(input.projectId, 'input.projectId'),
    title: requireText(input.title, 'input.title'),
    dueAt: optionalIso(input.dueAt, 'input.dueAt'),
    createdAt: nowIso(options),
  };
}

export function milestoneProgress(tasks, milestoneId) {
  indexById(tasks);
  const scoped = tasks.filter((t) => t.milestoneId === milestoneId);
  const completed = scoped.filter((t) => (t.status ?? (t.done ? 'Completed' : 'Pending')) === 'Completed').length;
  return {
    milestoneId,
    total: scoped.length,
    completed,
    percent: scoped.length ? Math.round((completed / scoped.length) * 100) : 0,
  };
}

export function projectProgress(tasks, projectId, now) {
  indexById(tasks);
  const scoped = tasks.filter((t) => t.projectId === projectId);
  const byStatus = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0]));
  for (const t of scoped) byStatus[t.status ?? (t.done ? 'Completed' : 'Pending')] += 1;
  return {
    projectId,
    total: scoped.length,
    byStatus,
    completed: byStatus.Completed,
    percent: scoped.length ? Math.round((byStatus.Completed / scoped.length) * 100) : 0,
    overdue: overdueTasks(scoped, now).length,
    blocked: scoped.filter((t) => isBlocked(t, tasks)).length,
  };
}
