import { runGuarded } from '@/lib/unsavedGuard';
import { topOf } from './navModel';
import type { Nav } from './useNav';

/**
 * A page over another (the plan over Track, the gig wizard or a quote) is in front, so Back closes it
 * first. What is typed beneath stays where it is and isn't asked about; what is typed on this page is.
 * False when no page is on top.
 */
export function closePageOnTop(nav: Nav): boolean {
  const over = topOf(nav.now()).over;
  if (!over) return false;
  runGuarded(() => nav.close(over.id), undefined, undefined, nav.backFloor(over.key));
  return true;
}
