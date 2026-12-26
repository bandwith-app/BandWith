import React from 'react';
import { watchSize } from '@/lib/watchSize';

export const FIT = { min: 18, max: 34, /** On a tablet or a computer. */ wide: 52 };
type Hunt = { key: string; lo: number; hi: number; size: number; done: boolean; none: boolean; wide: number; again: number; /** Whole only with its end under the corner. */ under?: boolean };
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

/** Under a closed summary: not on the page, though it has its place. */
const FOLDED = 'details:not([open]) > :not(summary)';
/** The letters of a line or of the page, wherever they are inside it: a box is as wide as the page. */
export const inkOf = (l: Element): DOMRect[] => {
  const w = document.createTreeWalker(l, 4 /* text */), out: DOMRect[] = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent?.trim() && !n.parentElement?.closest(FOLDED)) { const r = document.createRange(); r.selectNodeContents(n); out.push(...(r.getClientRects?.() ?? [])); }
  return out;
};
/** Something at the page's end lies where the two buttons are. */
const covered = (B: HTMLElement, boxes: DOMRect[][], c: { width: number; height: number }, pad: number) => {
  const p = B.getBoundingClientRect(), left = p.left + B.clientWidth - c.width, top = p.top + B.clientHeight - Math.max(0, pad - 24) - c.height;
  return boxes.some((rs) => rs.some((r) => r.width > 0 && r.right > left && r.bottom - p.top + B.scrollTop > top - p.top));
};

/**
 * The largest size at which a whole chart is on one screen, or null when it is too long and has to scroll.
 * Found before anything is painted. `rest`: the song plays (or the page is drawn on), so once found nothing moves.
 * `words`: the lyrics, from the reader's own size up, never smaller, and never at a size that breaks a line.
 * `clear`: the page's own bottom padding is kept free too (Play stays there, over the music).
 * `corner`: two buttons lie over the page's end, on the right: no words and no bars under them. When not even the
 * smallest size does that, the whole page as before, and `under` says it: it needs room to scroll.
 */
export function useFit(body: React.RefObject<HTMLElement | null>, on: boolean, what: string, rest: boolean, clear = false, words?: { from: number; max: number }, corner?: { width: number; height: number; under: (is: boolean) => void }): number | null {
  const [room, setRoom] = React.useState(''), key = `${what}|${room}`, [h, setH] = React.useState<Hunt>(() => start(key, 0, FIT.max, words?.from)), tall = React.useRef(0), found = React.useRef<string | null>(null);
  const from = words?.from, most = words?.max, still = rest && h.done && found.current === what;
  const top = () => most ?? ((body.current?.clientWidth ?? 0) > 700 ? FIT.wide : FIT.max);
  const live = React.useRef(rest); live.current = rest;
  React.useLayoutEffect(() => {
    const B = body.current; if (!on || !B) return;
    const see = () => { if (!live.current) setRoom(`${B.clientWidth}x${B.clientHeight}`); };
    return watchSize(B, see);
  }, [on, what, rest]);
  React.useLayoutEffect(() => {
    const B = body.current, el = B?.querySelector<HTMLElement>('[data-fit]'); if (!on || !B || !el || still) return;
    if (h.key !== key) { setH(start(key, 0, top(), from)); return; }
    if (h.done) { tall.current = el.offsetHeight; found.current = what;
      // What comes after the song (who sings what) may lie there: the page scrolls then, at the same size.
      corner?.under(!!h.under || covered(B, [...el.querySelectorAll('button')].map((x) => [x.getBoundingClientRect()]).concat([inkOf(el)]), corner, clear ? parseFloat(getComputedStyle(B).paddingBottom) || 0 : 0)); return; }
    const lines = words ? [...el.querySelectorAll<HTMLElement>('[data-line]')] : [];
    // What comes after the words (who sings what) may be further down.
    const end = (lines[lines.length - 1] ?? el).getBoundingClientRect().bottom - B.getBoundingClientRect().top + B.scrollTop;
    const pad = clear ? parseFloat(getComputedStyle(B).paddingBottom) || 0 : 0, whole = end + Math.max(12, pad) <= B.clientHeight;
    const hit = whole && !!corner && !h.under && covered(B, words ? lines.map(inkOf) : [...el.querySelectorAll('[data-cell]')].map((c) => [c.getBoundingClientRect()]), corner, pad);
    if (hit && h.wide < 0) { setH({ ...h, under: true }); return; }
    setH(step(h, whole && !hit, words ? rows(lines, h.size) : [...el.querySelectorAll<HTMLElement>('[data-cell]')].filter((c) => c.scrollWidth > c.clientWidth + 1).length));
  }, [on, key, h, rest]);
  // A phrase is engraved a moment later and takes its room then.
  React.useEffect(() => {
    const el = body.current?.querySelector<HTMLElement>('[data-fit]'); if (!on || !el || !h.done || rest) return;
    return watchSize(el, () => { if (Math.abs(el.offsetHeight - tall.current) > 3 && h.again < 3) setH(start(h.key, h.again + 1, top(), from)); });
  }, [on, h, rest]);
  return on && !h.none ? h.size : null;
}
