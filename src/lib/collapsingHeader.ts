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
 * Collapsed state for the header above the scroller in `ref`. Off (always
 * open) while `enabled` is false, e.g. in Laptop pose, where the controls
 * live on the Deck and the words have the whole Display. `resetKey`: a new
 * song opens with the header shown.
 */
export function useCollapsingHeader(
  ref: React.RefObject<HTMLElement | null>,
  enabled: boolean,
  resetKey?: unknown,
): [boolean, (v: boolean) => void] {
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
      setCollapsed((c) => nextCollapsed(c, top, prev));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref, enabled, resetKey]);
  return [enabled && collapsed, setCollapsed];
}
