import test from 'node:test';
import assert from 'node:assert/strict';
import { getDeletedNoteIds, hasDeleteEditConflict, mergeNotes } from './workspace-merge.mjs';

test('mergeNotes keeps local, adds remote-only, drops tombstones and malformed', () => {
  const merged = mergeNotes(
    [{ id: 'a', body: 'local' }, { id: 'b', body: 'gone' }, null, { noId: true }],
    [{ id: 'a', body: 'remote' }, { id: 'c', body: 'remote only' }, 'bad'],
    ['b'],
  );
  assert.deepEqual(merged, [{ id: 'a', body: 'local' }, { id: 'c', body: 'remote only' }]);
});

test('delete/edit conflict detected both directions, none when clean', () => {
  assert.equal(hasDeleteEditConflict([{ id: 'a' }], [], [{ id: 'b' }], ['a']), true);
  assert.equal(hasDeleteEditConflict([{ id: 'a' }], ['b'], [{ id: 'b' }], []), true);
  assert.equal(hasDeleteEditConflict([{ id: 'a' }], ['x'], [{ id: 'b' }], ['y']), false);
  assert.equal(hasDeleteEditConflict(null, [], undefined, []), false);
});

test('getDeletedNoteIds filters malformed input', () => {
  assert.deepEqual(getDeletedNoteIds({ deletedNoteIds: ['a', 1, null, 'b'] }), ['a', 'b']);
  assert.deepEqual(getDeletedNoteIds(null), []);
  assert.deepEqual(getDeletedNoteIds({}), []);
});
