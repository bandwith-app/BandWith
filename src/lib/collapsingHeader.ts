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
 * How long a fold or unfold moves the layout (the 200 ms height transition,
 * plus a frame or two). Scroll events in that window come from the layout,
 * not from the reader: the scroll pulled back to the new end, or the browser
 * putting it back when the box shrinks again (scroll anchoring). Left to
 * settleCollapsed they folded and opened the header on their own, forever,
 * on a song a little longer than the screen (Android 12-03, Chrome too).
 */
export const SETTLE_MS = 320;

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
  const [collapsed, setState] = React.useState(false);
  // The state as the scroll handler sees it, and until when the layout is still moving.
  const live = React.useRef({ collapsed: false, settleUntil: 0 });
  const set = React.useCallback((v: boolean) => {
    if (live.current.collapsed !== v) live.current = { collapsed: v, settleUntil: Date.now() + SETTLE_MS };
    setState(v);
  }, []);
  React.useEffect(() => {
    live.current = { collapsed: false, settleUntil: 0 };
    setState(false);
  }, [resetKey, enabled]);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let last = el.scrollTop;
    const onScroll = () => {
      const top = el.scrollTop;
      const prev = last;
      last = top;
      // The fold is still moving the layout: these moves are not the reader's.
      if (Date.now() < live.current.settleUntil) return;
      const max = el.scrollHeight - el.clientHeight;
      const gain = foldsByRef.current?.() ?? 0;
      const next = settleCollapsed(live.current.collapsed, top, prev, max, gain);
      if (next !== live.current.collapsed) set(next);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref, enabled, resetKey, set]);
  return [enabled && collapsed, set];
}
