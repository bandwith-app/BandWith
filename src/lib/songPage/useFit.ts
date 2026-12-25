import React from 'react';

export const FIT = { min: 18, max: 34, /** On a tablet or a computer. */ wide: 52 };
type Hunt = { key: string; lo: number; hi: number; size: number; done: boolean; none: boolean; wide: number; again: number };
/** One step of the search: the size just drawn fits, or it doesn't. */
export function step(h: Hunt, fits: boolean, wide: number): Hunt {
  // The smallest first: if even that is too tall, the chart scrolls at the reader's own size.
  if (h.wide < 0) return fits ? { ...h, wide, size: h.hi } : { ...h, wide, done: true, none: true };
  const ok = fits && wide <= h.wide, lo = ok ? h.size : h.lo, hi = ok ? h.hi : h.size - 1;
  return lo >= hi ? { ...h, lo, hi, size: lo, done: true } : { ...h, lo, hi, size: Math.ceil((lo + hi) / 2) };
}
const start = (key: string, again = 0, max = FIT.max): Hunt => ({ key, lo: FIT.min, hi: max, size: FIT.min, done: false, none: false, wide: -1, again });

/**
 * The largest size at which a whole chart is on one screen, or null when it is too long and has to scroll.
 * Found before anything is painted. `rest`: the page is being drawn on, so nothing moves under the hand.
 * `clear`: the page's own bottom padding is kept free too (Play stays there, over the music).
 */
export function useFit(body: React.RefObject<HTMLElement | null>, on: boolean, what: string, rest: boolean, clear = false): number | null {
  const [room, setRoom] = React.useState(''), key = `${what}|${room}`, [h, setH] = React.useState<Hunt>(() => start(key)), tall = React.useRef(0);
  const top = () => ((body.current?.clientWidth ?? 0) > 700 ? FIT.wide : FIT.max);
  const live = React.useRef(rest); live.current = rest;
  React.useLayoutEffect(() => {
    const B = body.current; if (!on || !B) return;
    const see = () => { if (!live.current) setRoom(`${B.clientWidth}x${B.clientHeight}`); };
    see(); const o = new ResizeObserver(see); o.observe(B); return () => o.disconnect();
  }, [on, what, rest]);
  React.useLayoutEffect(() => {
    const B = body.current, el = B?.querySelector<HTMLElement>('[data-fit]'); if (!on || !B || !el || rest) return;
    if (h.key !== key) { setH(start(key, 0, top())); return; }
    if (h.done) { tall.current = el.offsetHeight; return; }
    const end = el.getBoundingClientRect().bottom - B.getBoundingClientRect().top + B.scrollTop;
    setH(step(h, end + Math.max(12, clear ? parseFloat(getComputedStyle(B).paddingBottom) || 0 : 0) <= B.clientHeight, [...el.querySelectorAll<HTMLElement>('[data-cell]')].filter((c) => c.scrollWidth > c.clientWidth + 1).length));
  }, [on, key, h, rest]);
  // A phrase is engraved a moment later and takes its room then.
  React.useEffect(() => {
    const el = body.current?.querySelector<HTMLElement>('[data-fit]'); if (!on || !el || !h.done || rest) return;
    const o = new ResizeObserver(() => { if (Math.abs(el.offsetHeight - tall.current) > 3 && h.again < 3) setH(start(h.key, h.again + 1, top())); });
    o.observe(el); return () => o.disconnect();
  }, [on, h, rest]);
  return on && !h.none ? h.size : null;
}
