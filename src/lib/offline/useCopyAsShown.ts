import { useEffect, useRef } from 'react';
import { changeCopy } from './keptCopy';

/**
 * A page that changes its own list after a save (one edited, added, deleted) without reading it again: the copy
 * kept on this device follows what is on screen, or with no signal the page would open as it was before.
 */
export function useCopyAsShown<T>(
  name: string,
  bandId: string | null | undefined,
  shown: T | null,
  {
    fresh,
    hold = false,
    keep = (_was, now) => now,
  }: {
    /** What is on screen was read from the server, for this very page: never a copy, never another band's. */
    fresh: () => boolean;
    /** Shown before the server has said yes: kept once it has. */
    hold?: boolean;
    /** What to keep, when it isn't just what is on screen: a row whose Undo is still offered is not deleted yet. */
    keep?: (was: T, now: T) => T;
  },
): void {
  const last = useRef(shown);
  useEffect(() => {
    if (hold || last.current === shown) return;
    last.current = shown;
    if (shown !== null && fresh()) void changeCopy<T>(name, bandId, (was) => keep(was, shown));
  });
}
