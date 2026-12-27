/**
 * The Duo opened flat, or folded like a laptop, in the middle of a song: the two poses scroll two different boxes,
 * and what was being read stays at the top of the one that is seen (final review, Dec 27: it went back to line 1).
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

/** What a song is made of, from top to bottom: its lines of words, its rows of bars, its pages. */
const PIECES = '[data-line], [data-cell], [data-page-box]';

/** Only the song's: the page around it has pieces of its own. */
const piecesOf = (box: HTMLElement) => (box.querySelector('[data-v2-laptop-song], [data-stage-song-body]') ?? box).querySelectorAll(PIECES);

export interface ReadingAt {
  /** Which piece, among the song's; -1: the very top, with what stands over the first one. */
  piece: number;
  /** How much of it had gone over the top, 0 to 1 (a page is taller than the screen). */
  gone: number;
}

/** What is pinned at the top of the box (the song's title on the upright half) covers what passes under it. */
const topOf = (box: HTMLElement): number => {
  const top = box.getBoundingClientRect().top;
  const pinned = box.querySelector('[data-v2-title-row]');
  if (!pinned || getComputedStyle(pinned).position !== 'sticky') return top;
  return Math.max(top, pinned.getBoundingClientRect().bottom);
};

export function readingAt(box: HTMLElement): ReadingAt | null {
  if (box.scrollTop <= 0) return piecesOf(box).length ? { piece: -1, gone: 0 } : null;
  const top = topOf(box);
  const pieces = [...piecesOf(box)];
  const piece = pieces.findIndex((p) => p.getBoundingClientRect().bottom > top + 1);
  if (piece < 0) return null;
  const r = pieces[piece].getBoundingClientRect();
  return { piece, gone: r.height > 0 ? Math.min(1, Math.max(0, (top - r.top) / r.height)) : 0 };
}

export function readFrom(box: HTMLElement, at: ReadingAt): void {
  if (at.piece < 0) {
    box.scrollTop = 0;
    return;
  }
  const p = piecesOf(box)[at.piece];
  if (!p) return;
  const r = p.getBoundingClientRect();
  const by = r.top + r.height * at.gone - topOf(box);
  if (Math.abs(by) > 1) box.scrollTop += by;
}

/** Pages and large words take their size a little after the pose: put back again until then. */
const AGAIN_MS = [0, 120, 320];

/**
 * `box`: the box that scrolls in this pose. `song`: the song and how it is read; another one starts at its top.
 * `on`: false while the band plays it (the song follows by itself).
 */
export function useKeepReading(laptop: boolean, song: string, on: boolean, box: () => HTMLElement | null) {
  const last = useRef<{ song: string; at: ReadingAt } | null>(null);
  const putting = useRef(false);
  const now = useRef({ song, box });
  now.current = { song, box };

  useEffect(() => {
    if (!on) return;
    const read = (el: HTMLElement) => {
      const at = readingAt(el);
      last.current = at && { song: now.current.song, at };
    };
    const onScroll = (e: Event) => {
      const el = now.current.box();
      if (putting.current || !el || e.target !== el) return;
      read(el);
    };
    // The band just stopped: the song followed by itself up to here.
    const here = putting.current ? null : now.current.box();
    if (here) read(here);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, [on]);

  const pose = useRef(laptop);
  useLayoutEffect(() => {
    if (pose.current === laptop) return;
    pose.current = laptop;
    const was = last.current;
    if (!on || !was || was.song !== song) return;
    putting.current = true;
    const put = () => {
      const el = now.current.box();
      if (el && now.current.song === was.song) readFrom(el, was.at);
    };
    put();
    const frame = requestAnimationFrame(put);
    const timers = AGAIN_MS.map((ms) => window.setTimeout(put, ms));
    const stop = () => {
      cancelAnimationFrame(frame);
      timers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(end);
      window.removeEventListener('pointerdown', stop, true);
      window.removeEventListener('wheel', stop, true);
      putting.current = false;
    };
    // A finger on the song: it is the person's from there.
    const end = window.setTimeout(stop, AGAIN_MS[AGAIN_MS.length - 1] + 60);
    window.addEventListener('pointerdown', stop, true);
    window.addEventListener('wheel', stop, { capture: true, passive: true });
    return stop;
    // Only the pose: a song or a view that changes starts at its top.
  }, [laptop]); // eslint-disable-line react-hooks/exhaustive-deps
}
