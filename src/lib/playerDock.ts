import { useSyncExternalStore } from 'react';

/**
 * The place a setlist's own page keeps for its player: while that setlist plays, the mini player
 * is its bar (one Pause on screen, not two). Anywhere else it floats as always.
 */
export interface PlayerDock {
  el: HTMLElement;
  setlistId: string;
}
let now: PlayerDock | null = null;
const listeners = new Set<() => void>();
const set = (next: PlayerDock | null) => {
  now = next;
  listeners.forEach((l) => l());
};

/** The page's place is there; the function returned takes it away (not the next page's). */
export function givePlayerDock(el: HTMLElement, setlistId: string): () => void {
  const me: PlayerDock = { el, setlistId };
  set(me);
  return () => {
    if (now === me) set(null);
  };
}

export const usePlayerDock = (): PlayerDock | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => now,
    () => null,
  );
