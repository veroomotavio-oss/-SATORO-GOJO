import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTask, fromLegacyTask, toLegacyTask, transitionTask, assignTask,
  addDependency, removeDependency, findDependencyCycle, blockedBy, readyTasks,
  addDeliverable, overdueTasks, dueSoonTasks, createMilestone,
  milestoneProgress, projectProgress,
} from './project-tasks.mjs';

const NOW = '2026-12-24T09:00:00.000Z';
const legacy = (id, done = false) => ({
  id, title: `Task ${id}`, projectId: 'proj-1', priority: 'Medium', done, createdAt: NOW,
});

test('legacy done mapping round-trips losslessly', () => {
  assert.equal(fromLegacyTask(legacy('a', true)).status, 'Completed');
  assert.equal(fromLegacyTask(legacy('a', false)).status, 'Pending');
  assert.deepEqual(toLegacyTask(fromLegacyTask(legacy('a', true))), legacy('a', true));
  assert.deepEqual(toLegacyTask(fromLegacyTask(legacy('a', false))), legacy('a', false));
});

test('createTask keeps legacy fields and adds extended fields', () => {
  const task = createTask({
    id: 't1', title: 'Draft offer', projectId: 'proj-1', priority: 'High',
    assignee: { type: 'ai', id: 'sales', label: 'Sales Agent' },
    dueAt: '2026-12-26T09:00:00.000Z',
  }, { now: NOW });
  assert.equal(task.done, false);
  assert.equal(task.status, 'Pending');
  assert.equal(task.assignee.type, 'ai');
  assert.equal(task.activity[0].event, 'created');
  assert.throws(() => createTask({ title: 'X', projectId: 'p', priority: 'Urgent' }), /priority/);
  assert.throws(() => createTask({ title: 'X', projectId: 'p', assignee: { type: 'robot', id: 'r' } }), /assignee.type/);
});

test('status transitions validate moves and keep done in sync', () => {
  let task = createTask({ id: 't1', title: 'A', projectId: 'p' }, { now: NOW });
  task = transitionTask(task, 'In Progress', { now: NOW });
  task = transitionTask(task, 'Blocked', { now: NOW });
  assert.throws(() => transitionTask(task, 'Completed'), /Cannot move/);
  task = transitionTask(task, 'In Progress', { now: NOW });
  task = transitionTask(task, 'Completed', { now: NOW });
  assert.equal(task.done, true);
  assert.equal(task.completedAt, NOW);
  task = transitionTask(task, 'Pending', { now: NOW }); // reopen
  assert.equal(task.done, false);
  assert.equal(task.completedAt, null);
  assert.ok(task.activity.filter((a) => a.event === 'status_changed').length >= 5);
});

test('dependencies block starting until complete; cycles are rejected', () => {
  let tasks = ['a', 'b', 'c'].map((id) => createTask({ id, title: id, projectId: 'p' }, { now: NOW }));
  tasks = addDependency(tasks, 'b', 'a', { now: NOW });
  tasks = addDependency(tasks, 'c', 'b', { now: NOW });
  assert.throws(() => addDependency(tasks, 'a', 'c'), /cycle/);
  assert.throws(() => addDependency(tasks, 'a', 'a'), /itself/);
  assert.throws(() => addDependency(tasks, 'a', 'missing'), /Unknown dependency/);
  assert.equal(findDependencyCycle(tasks), null);
  assert.deepEqual(blockedBy(tasks.find((t) => t.id === 'b'), tasks).map((b) => b.id), ['a']);
  assert.deepEqual(readyTasks(tasks).map((t) => t.id), ['a']);
  assert.throws(
    () => transitionTask(tasks.find((t) => t.id === 'b'), 'In Progress', { now: NOW, tasks }),
    /blocked by incomplete dependencies/,
  );
  const doneA = transitionTask(tasks.find((t) => t.id === 'a'), 'Completed', { now: NOW, tasks });
  tasks = tasks.map((t) => (t.id === 'a' ? doneA : t));
  assert.deepEqual(readyTasks(tasks).map((t) => t.id), ['b']);
  tasks = removeDependency(tasks, 'c', 'b', { now: NOW });
  assert.deepEqual(tasks.find((t) => t.id === 'c').dependsOn, []);
});

test('findDependencyCycle reports a hand-built cycle', () => {
  const tasks = [
    { ...createTask({ id: 'x', title: 'x', projectId: 'p' }, { now: NOW }), dependsOn: ['y'] },
    { ...createTask({ id: 'y', title: 'y', projectId: 'p' }, { now: NOW }), dependsOn: ['x'] },
  ];
  const cycle = findDependencyCycle(tasks);
  assert.ok(cycle.includes('x') && cycle.includes('y'));
});

test('assignment, deliverable metadata and activity history', () => {
  let task = createTask({ id: 't1', title: 'A', projectId: 'p' }, { now: NOW });
  task = assignTask(task, { type: 'human', id: 'owner', label: 'Otavio' }, { now: NOW });
  assert.equal(task.assignee.label, 'Otavio');
  task = addDeliverable(task, { id: 'd1', name: 'offer.pdf', mimeType: 'application/pdf', sizeBytes: 1234 }, { now: NOW });
  assert.equal(task.deliverables[0].storageState, 'metadata_only');
  assert.equal(task.deliverables[0].uri, null);
  task = addDeliverable(task, { id: 'd2', name: 'site draft', uri: 'workspace://draft' }, { now: NOW });
  assert.equal(task.deliverables[1].storageState, 'referenced');
  assert.throws(() => addDeliverable(task, { id: 'd1', name: 'dup' }), /already exists/);
  assert.ok(task.activity.some((a) => a.event === 'assigned'));
  assert.ok(task.activity.some((a) => a.event === 'deliverable_added'));
});

test('overdue and due-soon detection excludes completed', () => {
  const tasks = [
    createTask({ id: 'late', title: 'late', projectId: 'p', dueAt: '2026-12-20T09:00:00.000Z' }, { now: NOW }),
    createTask({ id: 'soon', title: 'soon', projectId: 'p', dueAt: '2026-12-25T09:00:00.000Z' }, { now: NOW }),
    createTask({ id: 'done-late', title: 'done', projectId: 'p', status: 'Completed', dueAt: '2026-12-20T09:00:00.000Z' }, { now: NOW }),
    createTask({ id: 'nodate', title: 'nodate', projectId: 'p' }, { now: NOW }),
  ];
  assert.deepEqual(overdueTasks(tasks, NOW).map((t) => t.id), ['late']);
  assert.deepEqual(dueSoonTasks(tasks, NOW, 48).map((t) => t.id), ['soon']);
});

test('milestone and project progress', () => {
  const milestone = createMilestone({ id: 'm1', projectId: 'p', title: 'Launch' }, { now: NOW });
  const tasks = [
    createTask({ id: 'a', title: 'a', projectId: 'p', milestoneId: 'm1', status: 'Completed' }, { now: NOW }),
    createTask({ id: 'b', title: 'b', projectId: 'p', milestoneId: milestone.id }, { now: NOW }),
    createTask({ id: 'c', title: 'c', projectId: 'other' }, { now: NOW }),
  ];
  assert.deepEqual(milestoneProgress(tasks, 'm1'), { milestoneId: 'm1', total: 2, completed: 1, percent: 50 });
  const progress = projectProgress(tasks, 'p', NOW);
  assert.equal(progress.total, 2);
  assert.equal(progress.percent, 50);
  assert.equal(progress.byStatus.Completed, 1);
});
