import { useSyncExternalStore } from 'react';

/**
 * No signal, and the bar that says it waits for the next page (it would push this one down under
 * a finger, OfflineBanner): its words are gone after a few seconds, so a small still mark on a
 * button that is always there keeps saying it (Back, the last button of the top bar, the rail's
 * profile). Off when the bar is there, in Live, and when the signal is back.
 */
let on = false;
const heard = new Set<() => void>();

export function publishOfflineMark(next: boolean): void {
  if (next === on) return;
  on = next;
  heard.forEach((l) => l());
}

export const useOfflineMark = (): boolean =>
  useSyncExternalStore(
    (l) => {
      heard.add(l);
      return () => void heard.delete(l);
    },
    () => on,
    () => false,
  );
