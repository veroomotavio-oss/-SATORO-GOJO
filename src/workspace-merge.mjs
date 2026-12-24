const getRecords = value => Array.isArray(value)
  ? value.filter(item => item && typeof item.id === 'string')
  : [];

export function getDeletedNoteIds(value) {
  const ids = value && typeof value === 'object' ? value.deletedNoteIds : [];
  return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [];
}

export function hasDeleteEditConflict(localNotes, localDeleted, remoteNotes, remoteDeleted) {
  const localIds = new Set(getRecords(localNotes).map(note => note.id));
  const remoteIds = new Set(getRecords(remoteNotes).map(note => note.id));
  return localDeleted.some(id => remoteIds.has(id)) || remoteDeleted.some(id => localIds.has(id));
}

export function mergeNotes(localNotes, remoteNotes, deletedIds) {
  const deleted = new Set(deletedIds);
  const local = getRecords(localNotes);
  const ids = new Set(local.map(note => note.id));
  const merged = [...local, ...getRecords(remoteNotes).filter(note => !ids.has(note.id))];
  return merged.filter(note => !deleted.has(note.id));
}
