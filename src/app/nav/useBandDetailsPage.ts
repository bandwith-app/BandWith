import { useCallback, useState } from 'react';
import { layerIn, topOf } from './navModel';
import type { Nav } from './useNav';

/**
 * Band details, the page beside the Band list. It belongs to the opening of Band it was opened from: another section,
 * or Band opened anew, never finds it there; a gig, a chat or a notification in front of Band covers it, and Back
 * finds it as it was. (It was a switch of its own: it stayed lit under whatever was opened next. Owner, Dec 29.)
 */
export function useBandDetailsPage(nav: Pick<Nav, 'top' | 'now' | 'state'>): [boolean, (on: boolean) => void, boolean] {
  const [of, setOf] = useState<number | null>(null);
  const { top } = nav;
  const open = of !== null && layerIn(top, 'identity')?.key === of && !top.over && (!top.detail || top.detail.id === 'profile');
  const { now } = nav;
  const set = useCallback((on: boolean) => setOf(on ? layerIn(topOf(now()), 'identity')?.key ?? null : null), [now]);
  // Still there beneath what covers it, with what was typed.
  const kept = of !== null && nav.state.stack.some((p) => p.hub?.key === of);
  return [open, set, kept];
}
