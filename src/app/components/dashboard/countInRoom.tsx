import React, { useLayoutEffect, useRef, useSyncExternalStore } from 'react';

/**
 * The count-in strip (StageCountIn) lies over the top of whichever Live screen
 * is up: Stage mode, Song only, the stage manager's full screen, the floor
 * wedge. The song under it makes room here: it starts below the strip, with
 * the first line (or bar) already lit, and stays where it is when the strip
 * goes at GO (owner 12-22: the count must not cover the song).
 */
export interface CountInStrip {
  /** The song counted in (null: whatever is on screen). */
  songId: string | null;
  /** The strip's bottom edge, px from the screen's top. */
  bottom: number;
}

let strip: CountInStrip | null = null;
/** It went before GO (Stop, Hide): the room goes with it. */
let cut = false;
const listeners = new Set<() => void>();

/** The strip says where it is; null when it leaves (`cut`: before GO). */
export function setCountInStrip(next: CountInStrip | null, wasCut = false) {
  if (next && strip && next.songId === strip.songId && next.bottom === strip.bottom) return;
  if (!next && !strip) return;
  strip = next;
  cut = !next && wasCut;
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const useCountInStrip = () => useSyncExternalStore(subscribe, () => strip, () => null);

/** How much of a scrolling box's top the strip covers now. */
export const countInCover = (boxTop: number): number => (strip ? Math.max(0, strip.bottom - boxTop) : 0);

/** Air between the strip and the song. */
const GAP = 12;

/** What scrolls the song: on a phone sideways the whole column, not the song's own box. Nothing scrolls yet: the nearest that could. */
const column = (el: Element): HTMLElement | null => {
  let could: HTMLElement | null = null;
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o !== 'auto' && o !== 'scroll') continue;
    if (p.scrollHeight > p.clientHeight + 1) return p;
    could ??= p;
  }
  return could;
};

const LIT = '[data-follow-now][data-line], [data-follow-now][data-cell]';

export interface CountInRoom {
  /** The song on screen (setlist row id). */
  songId: string | null | undefined;
  /** The band's playhead runs on it: the room stays until it stops, so nothing jumps at GO. */
  running: boolean;
  /** Light the first line (off: this device hides the moving highlight). */
  light: boolean;
  /** The first line and bar played ("section:line", "section:bar"), when known: an arrangement can start elsewhere. */
  firstLine?: string | null;
  firstCell?: string | null;
}

export function useCountInRoom(ref: React.RefObject<HTMLElement | null>, { songId, running, light, firstLine, firstCell }: CountInRoom) {
  const now = useCountInStrip();
  const mine = !!now && (now.songId == null || now.songId === (songId ?? null));
  const pad = useRef(0);
  const padSong = useRef<string | null | undefined>(undefined);

  // The room: before paint, in the same frame as the strip.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const box = column(root);
    const set = (next: number) => {
      const by = next - pad.current;
      if (!by) return;
      // Scrolled into the song: what is being read stays put.
      const at = box?.scrollTop ?? 0;
      pad.current = next;
      root.style.paddingTop = next ? `${next}px` : '';
      if (box && at > 0) box.scrollTop = Math.max(0, at + by);
    };
    if (padSong.current !== songId && !now) set(0);
    padSong.current = songId;
    if (now) {
      const top = root.getBoundingClientRect().top + (box?.scrollTop ?? 0);
      set(Math.max(0, Math.ceil(now.bottom + GAP - top)));
    } else if (cut || !running) set(0);
  }, [ref, now, running, songId]);

  // The first line, lit from the first count. Follow lights it itself when it is on and the song
  // opens on a sung line (FollowArea); otherwise (an intro, follow off) it is lit here.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !mine || !light) return;
    if (root.querySelector(LIT)) return;
    const el =
      (firstLine && root.querySelector(`[data-line="${firstLine}"]`)) ||
      (firstCell && root.querySelector(`[data-cell="${firstCell}"]`)) ||
      Array.from(root.querySelectorAll('[data-line]')).find((l) => !l.hasAttribute('data-chord-row') && l.textContent?.trim()) ||
      root.querySelector('[data-cell]');
    el?.setAttribute('data-count-first', '');
    return () => el?.removeAttribute('data-count-first');
  });

  // Played again from further down the song: back to its start, clear of the strip.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !mine || !now) return;
    const el = root.querySelector(`${LIT}, [data-count-first]`);
    const box = el && column(el);
    if (!el || !box) return;
    const r = el.getBoundingClientRect();
    const top = Math.max(box.getBoundingClientRect().top, now.bottom);
    const bottom = Math.min(box.getBoundingClientRect().bottom, window.innerHeight);
    if (r.top >= top && r.bottom <= bottom) return;
    // A third of the way down what can be read, as the follow scroll puts it.
    const room = Math.max(0, bottom - top - r.height);
    box.scrollTop = Math.max(0, box.scrollTop + r.top - top - Math.max(GAP, room / 3));
  }, [ref, mine, now, songId]);
}

/** The same, around a song that isn't in a FollowArea (the floor wedge). */
export const CountInRoomArea: React.FC<CountInRoom & { accent: string; children: React.ReactNode }> = ({ accent, children, ...room }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useCountInRoom(ref, room);
  return (
    <div ref={ref} style={{ ['--bw-follow' as string]: accent }}>
      {children}
    </div>
  );
};
