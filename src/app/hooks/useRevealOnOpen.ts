import { useEffect, useRef } from 'react';

/**
 * A panel that opens in the flow of a page (the calendar's day panel, the
 * band details form) is brought into view once it has its size, so its rows
 * and buttons don't stay under the floating tab bar (or the Duo's Deck bar)
 * until the person scrolls.
 *
 * The page scrolls down just enough for the panel's end to rest above the
 * scroller's scroll-padding-bottom (the bar's clearance: index.css,
 * tablet.css), and never so far that the panel's start goes under the page's
 * sticky header: a panel taller than the room shows from its top.
 *
 * `open`: falsy while closed; a value that changes when the panel shows
 * something else (another day) brings that into view too. `after`: the
 * panel's opening animation, in ms.
 */
export function useRevealOnOpen<T extends HTMLElement>(open: unknown, after = 260) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      if (ref.current) revealInScroller(ref.current);
    }, after);
    return () => window.clearTimeout(timer);
  }, [open, after]);
  return ref;
}

const px = (v: string) => Number.parseFloat(v) || 0;

/** The room of `el`'s scroller that nothing covers: below its sticky header, above its bottom clearance. */
export function scrollRoom(el: HTMLElement): { scroller: HTMLElement; top: number; bottom: number } | null {
  let scroller: HTMLElement | null = el.parentElement;
  while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 1)) {
    scroller = scroller.parentElement;
  }
  if (!scroller) return null;
  const box = scroller.getBoundingClientRect();
  const style = getComputedStyle(scroller);
  let top = box.top + px(style.scrollPaddingTop);
  const head = scroller.firstElementChild;
  if (head && !head.contains(el) && /sticky|fixed/.test(getComputedStyle(head).position)) {
    top = Math.max(top, head.getBoundingClientRect().bottom);
  }
  // 16 pt at least: with no bar under the page (the Duo open flat) the panel's last button
  // does not end on the screen's edge.
  const bottom = Math.min(box.bottom, window.innerHeight) - Math.max(16, px(style.scrollPaddingBottom));
  return { scroller, top, bottom };
}

export function revealInScroller(el: HTMLElement) {
  const room = scrollRoom(el);
  if (!room) return;
  const r = el.getBoundingClientRect();
  const down = Math.min(r.bottom - room.bottom, r.top - room.top - 8);
  if (down <= 1) return;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  room.scroller.scrollBy({ top: down, behavior: calm ? 'auto' : 'smooth' });
}
