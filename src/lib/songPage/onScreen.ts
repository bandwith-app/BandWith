import { useEffect, useSyncExternalStore } from 'react';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';

/**
 * Which song's new page is on screen (Repertoire 2.0). `page`: it has the song's player in it, so
 * the mini player isn't there too; `editor`: its editor is in its place.
 */
export interface SongOnScreen {
  id: string;
  as: 'page' | 'editor';
}
let now: SongOnScreen | null = null;
const listeners = new Set<() => void>();
const set = (next: SongOnScreen | null) => {
  now = next;
  listeners.forEach((l) => l());
};
// The song of who has left is nobody's here.
onDeviceAccountLeaves(() => set(null));

export function useSayOnScreen(id: string | null, as: SongOnScreen['as']): void {
  useEffect(() => {
    if (!id) return;
    const me: SongOnScreen = { id, as };
    set(me);
    return () => {
      // One page goes as the next comes: the one gone doesn't take the other's place.
      if (now === me) set(null);
    };
  }, [id, as]);
}

export const useSongOnScreen = (): SongOnScreen | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => now,
    () => null,
  );
