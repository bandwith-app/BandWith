import { useCallback, useEffect, useState } from 'react';

/**
 * A main button tapped before the field it needs is filled: the line that says so comes beside the button and the
 * page scrolls to the field. After the line is there: it makes the bar taller, and a page scrolled before it could
 * leave the field under the bar (320 px, 200% text). Every tap brings the field back in view.
 * At the normal size the page moves as `block` says.
 */
export function useNudge(testId: string, block: 'nearest' | 'center') {
  const [taps, setTaps] = useState(0);
  useEffect(() => {
    if (!taps) return;
    const field = document.querySelector(`[data-testid="${testId}"]`);
    if (!document.body.classList.contains('bw-large-text')) return void field?.scrollIntoView?.({ block, behavior: 'smooth' });
    // Taller than what is in view (New gig's open calendar): from its top.
    const room = field?.closest('.overflow-y-auto')?.clientHeight ?? 0;
    const tall = room > 0 && field!.getBoundingClientRect().height > room;
    field?.scrollIntoView?.({ block: tall ? 'start' : 'center', behavior: 'smooth' });
  }, [taps, testId, block]);
  return { nudged: taps > 0, nudge: useCallback(() => setTaps((n) => n + 1), []), settle: useCallback(() => setTaps(0), []) };
}
