/**
 * A header that steps aside while the person reads (partner feedback 12-02,
 * #4): the lyrics reader's title, size buttons, views, key and My notes took
 * about 30% of a phone's height on stage. Scrolling down folds it to one
 * line; scrolling up, reaching the top or tapping the bar brings it back.
 */
import React from 'react';

/** Folds after this much scroll from the top, and only on moves bigger than JITTER. */
export const COLLAPSE_AFTER = 56;
const JITTER = 6;

/** The next state for a scroll from `last` to `top` (px). */
export function nextCollapsed(collapsed: boolean, top: number, last: number): boolean {
  if (top <= 8) return false;
  const delta = top - last;
  if (Math.abs(delta) < JITTER) return collapsed;
  if (delta > 0) return top > COLLAPSE_AFTER ? true : collapsed;
  return false;
}

/**
 * The next state for one scroll event, with the box's measures: `max` is how
 * far it scrolls now, `foldsBy` how much room folding gives it.
 *
 * Folding makes the box taller, so a song just longer than the screen scrolls
 * less once folded and the browser pulls the scroll back to the new end. That
 * move up is not the reader's: left to nextCollapsed it opened the header,
 * which folded again, and so on (seen on Android, 12-02). So:
 * - a move up that lands on the end while folded is that pull-back: no change;
 * - a song that would scroll no more than the top margin once folded doesn't
 *   fold at all (nothing to gain, and the pull-back would reach the top).
 */
export function settleCollapsed(collapsed: boolean, top: number, last: number, max: number, foldsBy = 0): boolean {
  if (collapsed && top < last && top >= max - 1 && top > 8) return true;
  const next = nextCollapsed(collapsed, top, last);
  if (next && !collapsed && max - foldsBy <= 8) return false;
  return next;
}

/**
 * Collapsed state for the header above the scroller in `ref`. Off (always
 * open) while `enabled` is false, e.g. in Laptop pose, where the controls
 * live on the Deck and the words have the whole Display. `resetKey`: a new
 * song opens with the header shown.
 */
export function useCollapsingHeader(
  ref: React.RefObject<HTMLElement | null>,
  enabled: boolean,
  resetKey?: unknown,
  /** How much room folding gives the scroller (the folding area's height). */
  foldsBy?: () => number,
): [boolean, (v: boolean) => void] {
  const foldsByRef = React.useRef(foldsBy);
  foldsByRef.current = foldsBy;
  const [collapsed, setCollapsed] = React.useState(false);
  React.useEffect(() => setCollapsed(false), [resetKey, enabled]);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let last = el.scrollTop;
    const onScroll = () => {
      const top = el.scrollTop;
      // The updater may run later (batched): it gets this scroll's values, not `last` as it is by then.
      const prev = last;
      last = top;
      const max = el.scrollHeight - el.clientHeight;
      const gain = foldsByRef.current?.() ?? 0;
      setCollapsed((c) => settleCollapsed(c, top, prev, max, gain));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref, enabled, resetKey]);
  return [enabled && collapsed, setCollapsed];
}
