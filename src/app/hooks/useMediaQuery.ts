import { useCallback, useSyncExternalStore } from 'react';

const listOf = (query: string) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query) : null);

/** Whether a media query holds now, kept as the screen turns, folds or resizes. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const list = listOf(query);
      list?.addEventListener('change', changed);
      return () => list?.removeEventListener('change', changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => !!listOf(query)?.matches, () => false);
}
