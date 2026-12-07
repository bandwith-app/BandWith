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
 * panel's opening animation, in ms. The page moves once, when the panel has
 * really stopped: on a slow device the animation can start late, and a
 * place measured while it still slides is a few points off.
 */
export function useRevealOnOpen<T extends HTMLElement>(open: unknown, after = 260) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    if (!open) return;
    let stop = () => {};
    const timer = window.setTimeout(() => {
      const el = ref.current;
      if (el) stop = whenStill(el, () => revealInScroller(el));
    }, after);
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [open, after]);
  return ref;
}

/**
 * Calls `done` once `el` has kept its place and size for three frames and
 * nothing clips it any more (its own animated height, or its wrapper's), or
 * after `limit` ms at the latest. Returns the way to call it off.
 */
export function whenStill(el: HTMLElement, done: () => void, limit = 1500): () => void {
  if (typeof window.requestAnimationFrame !== 'function') {
    done();
    return () => {};
  }
  const start = performance.now();
  let frame = 0;
  let last = '';
  let same = 0;
  const tick = () => {
    const r = el.getBoundingClientRect();
    const wrap = el.parentElement?.getBoundingClientRect();
    const clipped = el.scrollHeight > el.clientHeight + 1 || (!!wrap && wrap.height + 1 < r.height);
    const now = `${Math.round(r.top)}|${Math.round(r.height)}|${Math.round(wrap?.height ?? 0)}`;
    same = !clipped && now === last ? same + 1 : 0;
    last = now;
    if (same >= 2 || performance.now() - start > limit) done();
    else frame = window.requestAnimationFrame(tick);
  };
  frame = window.requestAnimationFrame(tick);
  return () => window.cancelAnimationFrame(frame);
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
