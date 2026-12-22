import { useCallback, useEffect, useState } from 'react';
import { placeKey, topOf, type Place } from './navModel';
import type { Nav } from './useNav';

/** The page itself: what opens inside it (a quote in Quotes) doesn't leave it. */
const pageKey = (p: Place) => placeKey(p.hub && !p.over ? { ...p, detail: null, aside: null } : p);
const isBareTab = (p: Place) => !p.hub && !p.over && (!p.detail || !!p.detail.own);

/**
 * A page a notification opened is in front: what comes up by itself (an invitation to answer, the
 * money card, What's new) waits until the person leaves it, instead of covering what they tapped.
 * `mark()` once that page is open; `mark(true)` also while its gig still loads, wherever the tap
 * came from. A plain tab (Home, the Calendar) holds nothing back. `clear()`: it didn't open.
 */
export function useNoticeInFront(nav: Pick<Nav, 'state' | 'now'>) {
  const [at, setAt] = useState<string | null>(null);
  const here = pageKey(topOf(nav.state));
  const { now } = nav;
  const mark = useCallback((loading = false) => {
    const top = topOf(now());
    setAt(loading || !isBareTab(top) ? pageKey(top) : null);
  }, [now]);
  const clear = useCallback(() => setAt(null), []);
  useEffect(() => {
    // Left: coming back to it later is not the notification any more.
    if (at !== null && pageKey(topOf(now())) !== at) setAt(null);
  }, [at, here, now]);
  return { inFront: at !== null && at === here, mark, clear };
}
