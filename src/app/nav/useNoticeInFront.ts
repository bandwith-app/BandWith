import { useCallback, useEffect, useState } from 'react';
import { placeKey, topOf, type Place } from './navModel';
import type { Nav } from './useNav';

const ownDetail = (p: Place) => !!p.detail && !p.detail.own;
/** The place, or (`page`) its page alone: what opens inside it, a member in Members, doesn't leave it. */
const keyOf = (p: Place, page: boolean) => placeKey(page && p.hub && !p.over ? { ...p, detail: null, aside: null } : p);
interface Hold {
  key: string;
  page: boolean;
  /** Its gig is still on its way: held back wherever the tap came from. */
  loading: boolean;
  /** What was held back when that gig was asked for: held again if it does not come. */
  before: Hold | null;
}

/**
 * A page a notification opened is in front: what comes up by itself (an invitation to answer, the
 * money card, What's new) waits until the person leaves it, instead of covering what they tapped.
 * `mark()` once that page is open; `mark(true)` also while its gig still loads. A plain tab (Home,
 * the Calendar) holds nothing back. `clear()`: the gig that was loading does not come.
 */
export function useNoticeInFront(nav: Pick<Nav, 'state' | 'now'>) {
  const [hold, setHold] = useState<Hold | null>(null);
  const { now } = nav;
  const mark = useCallback((loading = false) => {
    const top = topOf(now());
    const page = !ownDetail(top);
    const key = keyOf(top, page);
    setHold((h) => (loading || top.hub || top.over || !page ? { key, page, loading, before: loading ? (h?.loading ? h.before : h) : null } : null));
  }, [now]);
  const clear = useCallback(() => setHold((h) => (h?.loading ? h.before : h)), []);
  const stays = (at: Place) => !!hold && keyOf(at, hold.page) === hold.key;
  const inFront = stays(topOf(nav.state));
  useEffect(() => {
    // Left: coming back to it later is not the notification any more.
    if (hold && !inFront && keyOf(topOf(now()), hold.page) !== hold.key) setHold(null);
  }, [hold, inFront, now]);
  return { inFront, mark, clear };
}
