import React from 'react';
import { watchSize } from '@/lib/watchSize';
import { useTextScale } from '@/lib/textScale';

/** How much larger than laid out it is seen, with two fingers (ChartZoom). */
const seenAt = (el: Element) => Number(el.querySelector<HTMLElement>('[data-chart-zoom]')?.dataset.chartZoom ?? 1) || 1;

export const FIT = { min: 18, max: 34, /** On a tablet or a computer. */ wide: 52 };
type Hunt = { key: string; lo: number; hi: number; size: number; done: boolean; none: boolean; wide: number; again: number };
/** One step of the search: the size just drawn fits, or it doesn't. */
export function step(h: Hunt, fits: boolean, wide: number): Hunt {
  // The smallest first: if even that is too tall, the chart scrolls at the reader's own size.
  if (h.wide < 0) return fits ? { ...h, wide, size: h.hi } : { ...h, wide, done: true, none: true };
  const ok = fits && wide <= h.wide, lo = ok ? h.size : h.lo, hi = ok ? h.hi : h.size - 1;
  return lo >= hi ? { ...h, lo, hi, size: lo, done: true } : { ...h, lo, hi, size: Math.ceil((lo + hi) / 2) };
}
const start = (key: string, again = 0, max: number = FIT.max, min: number = FIT.min): Hunt => ({ key, lo: min, hi: Math.max(min, max), size: min, done: false, none: false, wide: -1, again });
/** Lines on the page, in half lines: one more means that a line broke at this size. */
const rows = (lines: HTMLElement[], size: number) => lines.reduce((n, l) => n + Math.round((2 * l.offsetHeight) / (size * 1.45)), 0);

/**
 * The largest size at which a whole chart is on one screen, or null when it is too long and has to scroll.
 * Found before anything is painted. `rest`: the song plays (or the page is drawn on), so once found nothing moves.
 * `words`: the lyrics, from the reader's own size up, never smaller, and never at a size that breaks a line.
 * With the phone's text enlarged the size looked for is the one drawn, and it is never smaller than the one
 * found at 100%: what grew around the words takes nothing from them, the song scrolls instead.
 * `clear`: the page's own bottom padding is kept free too (Play stays there, over the music).
 */
export function useFit(body: React.RefObject<HTMLElement | null>, on: boolean, what: string, rest: boolean, clear = false, words?: { from: number; max: number }): number | null {
  const scale = Math.max(1, useTextScale());
  /** The search counts in pixels as drawn: `scale` times what is written in the style. */
  const hunt = (k: string, again: number, max: number, min: number = FIT.min) => start(k, again, Math.floor(max * scale), Math.ceil(min * scale));
  const [room, setRoom] = React.useState(''), key = `${what}|${room}|${scale}`, [h, setH] = React.useState<Hunt>(() => hunt(key, 0, FIT.max, words?.from)), tall = React.useRef(0), found = React.useRef<string | null>(null);
  const from = words?.from, most = words?.max, still = rest && h.done && found.current === what;
  const top = () => most ?? ((body.current?.clientWidth ?? 0) > 700 ? FIT.wide : FIT.max);
  const live = React.useRef(rest); live.current = rest;
  const done = React.useRef(h.done); done.current = h.done;
  React.useLayoutEffect(() => {
    const B = body.current; if (!on || !B) return;
    // While it plays nothing moves, but a size not found yet, or being looked for again, is still looked for.
    const see = () => { if (!live.current || found.current !== what || !done.current) setRoom(`${B.clientWidth}x${B.clientHeight}`); };
    return watchSize(B, see);
  }, [on, what, rest]);
  React.useLayoutEffect(() => {
    const B = body.current, el = B?.querySelector<HTMLElement>('[data-fit]'); if (!on || !B || !el || still) return;
    if (h.key !== key) { setH(hunt(key, 0, top(), from)); return; }
    if (h.done) { tall.current = el.offsetHeight / seenAt(el); found.current = what; return; }
    // Opening to the whole window (Play from beside the list), the page has no height for a moment: nothing is judged on that.
    const box = getComputedStyle(B);
    if (B.clientHeight <= (parseFloat(box.paddingTop) || 0) + (parseFloat(box.paddingBottom) || 0)) return;
    const lines = words ? [...el.querySelectorAll<HTMLElement>('[data-line]')] : [];
    // What comes after the words (who sings what) may be further down.
    const last = (lines[lines.length - 1] ?? el).getBoundingClientRect();
    const large = seenAt(el);
    const end = last.bottom - (large > 1 ? last.height * (1 - 1 / large) : 0) - B.getBoundingClientRect().top + B.scrollTop;
    const pad = clear ? parseFloat(box.paddingBottom) || 0 : 0, whole = end + Math.max(12, pad) <= B.clientHeight;
    /** At 100% everything but the words is at least 1/scale of what it is now: the page would be this much taller for them. */
    const grew = 1 - 1 / scale, song = lines.length ? lines.reduce((n, l) => n + l.offsetHeight, 0) : last.height / large;
    const would = scale > 1 && h.size <= top() && (end - song) / scale + song + Math.max(12, pad / scale) <= B.clientHeight + Math.max(0, window.innerHeight - B.clientHeight) * grew;
    setH(step(h, whole || would, words ? rows(lines, h.size) : [...el.querySelectorAll<HTMLElement>('[data-cell]')].filter((c) => c.scrollWidth > c.clientWidth + 1).length));
  }, [on, key, h, rest]);
  // A phrase is engraved a moment later and takes its room then.
  React.useEffect(() => {
    const el = body.current?.querySelector<HTMLElement>('[data-fit]'); if (!on || !el || !h.done || rest) return;
    return watchSize(el, () => { if (Math.abs(el.offsetHeight / seenAt(el) - tall.current) > 3 && h.again < 3) setH(hunt(h.key, h.again + 1, top(), from)); });
  }, [on, h, rest]);
  return on && !h.none ? h.size / scale : null;
}
