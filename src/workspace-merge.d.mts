export function getDeletedNoteIds(value: unknown): string[];
export function hasDeleteEditConflict(localNotes: Array<{id:string}>, localDeleted: string[], remoteNotes: unknown, remoteDeleted: string[]): boolean;
export function mergeNotes<T extends {id:string}>(localNotes: T[], remoteNotes: unknown, deletedIds: string[]): T[];
