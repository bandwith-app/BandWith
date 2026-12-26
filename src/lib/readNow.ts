/**
 * The songs on the screen in Live, as their text or score is drawn (SongBody). Someone reads them now: what is new for
 * them (a score added or corrected) waits until the song is left, so that nothing moves or changes under their eyes.
 */
import { useEffect } from 'react';
import { onStageNow } from './onStage';

const read = new Map<string, { views: number; since: number }>();
const listeners = new Set<() => void>();

export const readNow = (songId: string): boolean => read.has(songId) && onStageNow();
/** Its first answer may still come this long after it is on the screen. */
export const SETTLES_MS = 3000;
/** The song has been on the screen long enough: what comes only now would move it. */
export const readAWhile = (songId: string): boolean => readNow(songId) && Date.now() - read.get(songId)!.since > SETTLES_MS;
/** Told when a song is left. */
export const onReadChange = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** While this song is drawn in Live. A page under Live, there before it opened, reads nothing. */
export function useReadNow(songId: string | null | undefined): void {
  useEffect(() => {
    if (!songId || !onStageNow()) return;
    const it = read.get(songId) ?? { views: 0, since: Date.now() };
    it.views++;
    read.set(songId, it);
    return () => {
      if (--it.views > 0) return;
      read.delete(songId);
      listeners.forEach((l) => l());
    };
  }, [songId]);
}
