import test from 'node:test';
import assert from 'node:assert/strict';
import { belongsToBusiness, createBusinessRecord, listBusinesses, scopeRecords, scopeWorkspace } from './business-scope.mjs';

test('legacy untagged records belong to default business', () => {
  assert.equal(belongsToBusiness({ id: '1' }, 'default'), true);
  assert.equal(belongsToBusiness({ id: '1' }, 'orvanta'), false);
  assert.equal(belongsToBusiness({ id: '1', businessId: 'orvanta' }, 'all'), true);
});

test('scopeRecords filters by business', () => {
  const rows = [{ id: 'a' }, { id: 'b', businessId: 'orvanta' }, { id: 'c', businessId: 'clips' }];
  assert.deepEqual(scopeRecords(rows, 'orvanta').map((r) => r.id), ['b']);
  assert.equal(scopeRecords(rows, 'all').length, 3);
});

test('listBusinesses merges records and seen ids, default first', () => {
  const list = listBusinesses(
    { businesses: [{ id: 'orvanta', name: 'Orvanta' }], crmLeads: [{ id: 'l1', businessId: 'clips' }] },
    { financeEntries: [{ id: 'f1' }] },
  );
  assert.deepEqual(list.map((b) => b.id), ['default', 'orvanta', 'clips']);
  assert.equal(list[1].name, 'Orvanta');
});

test('createBusinessRecord slugs name and rejects reserved all', () => {
  assert.equal(createBusinessRecord({ name: 'Orvanta Clips!' }).id, 'orvanta-clips');
  assert.throws(() => createBusinessRecord({ name: 'All' }), /reserved/);
  assert.throws(() => createBusinessRecord({}), /name is required/);
});

test('scopeWorkspace scopes collections and tasks follow projects', () => {
  const ws = {
    projects: [{ id: 'p1', businessId: 'orvanta' }, { id: 'p2' }],
    tasks: [{ id: 't1', projectId: 'p1' }, { id: 't2', projectId: 'p2' }],
    customers: [{ id: 'c1', businessId: 'orvanta' }],
    financeEntries: [{ id: 'f1' }, { id: 'f2', businessId: 'orvanta' }],
    approvals: [], opportunities: [], notes: [],
    moduleRecords: { businesses: [{ id: 'orvanta', name: 'Orvanta' }], crmLeads: [{ id: 'l1', businessId: 'clips' }] },
  };
  const scoped = scopeWorkspace(ws, 'orvanta');
  assert.deepEqual(scoped.projects.map((p) => p.id), ['p1']);
  assert.deepEqual(scoped.tasks.map((t) => t.id), ['t1']);
  assert.deepEqual(scoped.financeEntries.map((f) => f.id), ['f2']);
  assert.equal(scoped.moduleRecords.crmLeads.length, 0);
  assert.equal(scoped.moduleRecords.businesses.length, 1);
});
