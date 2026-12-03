/**
 * Whole or hidden: in a box that can't scroll, each part marked `data-whole` shows only when it
 * fits in full. A part the box's bottom edge would cut is hidden (visibility, so the layout
 * doesn't move and the next measure gives the same answer), never shown cut in half.
 *
 * Live v2, Laptop pose, Regia on (release gate 2, 12-03): under the Stage manager card the
 * NOW/NEXT deck had only what room was left, and "NEXT · VERSE 2 IN 17 BARS" showed halved just
 * above the transport.
 */
import { useLayoutEffect, type RefObject } from 'react';

/** Half a pixel of give, for sub-pixel layouts. */
const SLACK = 0.5;

/** For each part, true when it lies whole inside the box (top to bottom). */
export function wholeParts(box: { top: number; bottom: number }, parts: { top: number; bottom: number }[]): boolean[] {
  return parts.map((p) => p.top >= box.top - SLACK && p.bottom <= box.bottom + SLACK);
}

/** Shows or hides every `[data-whole]` part of `box` by whether it fits whole. */
export function fitWhole(box: HTMLElement): void {
  const parts = Array.from(box.querySelectorAll<HTMLElement>('[data-whole]'));
  const fits = wholeParts(box.getBoundingClientRect(), parts.map((p) => p.getBoundingClientRect()));
  parts.forEach((p, i) => {
    const hide = !fits[i];
    if (hide) p.setAttribute('data-cut', '');
    else p.removeAttribute('data-cut');
    p.style.visibility = hide ? 'hidden' : '';
  });
}

/** Keeps `fitWhole` true as the box resizes and its parts come, go or change size. */
export function useWholeOrHidden(ref: RefObject<HTMLElement | null>, on = true): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || !on) return;
    const run = () => fitWhole(box);
    run();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(run) : null;
    const watch = () => {
      ro?.disconnect();
      ro?.observe(box);
      box.querySelectorAll('[data-whole]').forEach((p) => ro?.observe(p));
    };
    watch();
    const mo = new MutationObserver(() => {
      watch();
      run();
    });
    mo.observe(box, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', run);
    return () => {
      ro?.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', run);
      box.querySelectorAll<HTMLElement>('[data-whole]').forEach((p) => {
        p.style.visibility = '';
        p.removeAttribute('data-cut');
      });
    };
  }, [ref, on]);
}
