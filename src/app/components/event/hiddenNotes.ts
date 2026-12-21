/**
 * Rehearsal notes deleted with Undo still open (case 62): off every list at
 * once (the rehearsal, Live, To practice, the song page), deleted for the
 * band when the Undo time is up (deferredDelete.ts). Undo shows them again.
 */
import { useSyncExternalStore } from 'react';

const hidden = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

export function hideNote(id: string, value = true): void {
  if (value) hidden.add(id);
  else hidden.delete(id);
  version++;
  listeners.forEach((l) => l());
}

export const isNoteHidden = (id: string): boolean => hidden.has(id);

/** The notes without the ones waiting for their delete. */
export function withoutHidden<T extends { id: string }>(notes: T[]): T[] {
  return hidden.size ? notes.filter((n) => !hidden.has(n.id)) : notes;
}

/** Changes whenever a note is hidden or shown again (a memo key). */
export function useHiddenNotesVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => version,
    () => version,
  );
}
