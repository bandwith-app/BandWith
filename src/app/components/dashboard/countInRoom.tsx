import React, { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { drawnCell } from '@/lib/songPage/drawnCell';
import { watchSize } from '@/lib/watchSize';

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
  /** Its sides, when it lies over a column of its own (a phone on its side: the title's). */
  left?: number;
  right?: number;
}

let strip: CountInStrip | null = null;
/** Live, before Play: where the strip's bottom edge will be. The song keeps clear of it from the start, so Play, GO and Stop move nothing. */
let ahead: number | null = null;
/** It went before GO (Stop, Hide): the room goes with it. */
let cut = false;
const listeners = new Set<() => void>();

/** The strip says where it is; null when it leaves (`cut`: before GO). */
export function setCountInStrip(next: CountInStrip | null, wasCut = false) {
  if (next && strip && next.songId === strip.songId && next.bottom === strip.bottom && next.left === strip.left && next.right === strip.right) return;
  if (!next && !strip) return;
  strip = next;
  cut = !next && wasCut;
  listeners.forEach((l) => l());
}

/** Live says where the strip will be (null: no count-in here, or it lies beside the song). */
export function setCountInAhead(bottom: number | null) {
  if (bottom === ahead) return;
  ahead = bottom;
  listeners.forEach((l) => l());
}

/** The strip lies over this box's column, not beside it. */
const over = (r: DOMRect): boolean => !strip || strip.left == null || strip.right == null || (strip.right > r.left + 1 && strip.left < r.right - 1);

/** The song's screen has just gone back to its top (another view, another song): put its first line clear of the strip again. */
export function countInAgain() {
  if (!strip) return;
  strip = { ...strip };
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const useCountInStrip = () => useSyncExternalStore(subscribe, () => strip, () => null);

const useCountInAhead = () => useSyncExternalStore(subscribe, () => ahead, () => null);

/** How much of a scrolling box's top the strip covers now. */
export const countInCover = (box: Element): number => {
  if (!strip) return 0;
  const r = box.getBoundingClientRect();
  return over(r) ? Math.max(0, strip.bottom - r.top) : 0;
};

/** Lines to read after the first while the band is counted in. */
const AHEAD = 2;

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

/** The song's own block, which makes the room: never hidden by hideCut. */
const ROOM = 'data-count-room';
const CUT = 'data-count-cut';
const SCREENS = '[data-bw-stage], .bw-song-only, [data-regia-full], .bw-fold-split';

/**
 * Above the song sit rows of its screen (a rehearsal's timer and notes, the
 * chord panel, the view tabs). The ones the strip would show cut in half are
 * hidden while it is up, their place kept, so the song doesn't move at GO.
 */
export function hideCut(strip: DOMRect) {
  const cut = new Set<Element>();
  /** A box with whole rows under the strip's foot (the panel above the song on an iPad): only its cut rows go. */
  const rowsBelow = (el: Element): boolean =>
    // A span of words is one line, whatever is drawn in it (the ♭ of "E♭m · 60 BPM" sits lower than its letters, the status has its dot).
    !(el.tagName === 'SPAN' && !el.querySelector('button, p, [role="img"]')) &&
    !el.matches('button, a, p, h1, h2, h3, h4, svg, [role="img"], [data-v2-now-next]') &&
    Array.from(el.children).some((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > strip.bottom + 1 && (r.top >= strip.bottom - 1 || rowsBelow(c));
    });
  const look = (el: Element) => {
    if (el.matches(`[${ROOM}], [data-v2-transport], [data-count-stop]`)) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      // Clear of the strip's foot, whole under it, or beside it (the setlist's column).
      if (r.bottom <= strip.bottom + 1 || r.top >= strip.bottom - 1 || r.right <= strip.left + 1 || r.left >= strip.right - 1) return;
      // (Much of the screen high: a layer around everything, as the beat light's frame, or a whole column.)
      const holds = el.matches('ol, ul') || r.height > window.innerHeight * 0.4 || !!el.querySelector(`[${ROOM}], [data-v2-transport], [data-count-stop]`) || rowsBelow(el);
      if (!holds) return void cut.add(el);
    } else if (getComputedStyle(el).display === 'none') return;
    Array.from(el.children).forEach(look);
  };
  document.querySelectorAll(SCREENS).forEach((screen) => Array.from(screen.children).forEach(look));
  document.querySelectorAll(`[${CUT}]`).forEach((el) => !cut.has(el) && el.removeAttribute(CUT));
  cut.forEach((el) => el.setAttribute(CUT, ''));
}
export const showCut = () => document.querySelectorAll(`[${CUT}]`).forEach((el) => el.removeAttribute(CUT));

/** The transport's own Stop is on screen, nothing over it: the strip needs none. */
export const stopOnScreen = (): boolean =>
  Array.from(document.querySelectorAll('[data-count-stop]')).some((b) => {
    const r = b.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const at = document.elementFromPoint?.(r.left + r.width / 2, r.top + r.height / 2);
    return !!at && b.contains(at);
  });

const LIT = '[data-follow-now][data-line], [data-follow-now][data-cell], [data-follow-now][data-structure-section]';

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
  /** Resume (rehearsals): the song goes on from the middle. `firstLine`/`firstCell` say where; its first line is never lit or shown. */
  resumed?: boolean;
}

export function useCountInRoom(ref: React.RefObject<HTMLElement | null>, { songId, running, light, firstLine, firstCell, resumed }: CountInRoom) {
  const now = useCountInStrip();
  const kept = useCountInAhead();
  const mine = !!now && (now.songId == null || now.songId === (songId ?? null));
  const pad = useRef(0);
  const padSong = useRef<string | null | undefined>(undefined);
  const ran = useRef(false);
  /** Resume: known a moment after the count-in (two messages), so the scroll waits for it. */
  const startsAt = resumed ? `${firstLine}|${firstCell}` : '';
  /** The first line (or bar, or section) to play. */
  const first = (root: HTMLElement): Element | null =>
    (firstLine && root.querySelector(`[data-line="${firstLine}"]`)) ||
    (firstCell && drawnCell(root, firstCell)) ||
    (resumed
      ? null
      : Array.from(root.querySelectorAll('[data-line]')).find((l) => !l.hasAttribute('data-chord-row') && l.textContent?.trim()) ||
        root.querySelector('[data-cell], [data-structure-section]'));

  // The room: before paint, in the same frame as the strip.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.setAttribute(ROOM, '');
    const box = column(root);
    const set = (next: number, still = false) => {
      const by = next - pad.current;
      if (!by) return;
      // Scrolled into the song: what is being read stays put.
      const at = box?.scrollTop ?? 0;
      pad.current = next;
      root.style.paddingTop = next ? `${next}px` : '';
      if (box && at > 0 && !still) box.scrollTop = Math.max(0, at + by);
    };
    const need = (bottom: number) => {
      const r = root.getBoundingClientRect();
      return now && !over(r) ? 0 : Math.max(0, Math.ceil(bottom + GAP - (r.top + (box?.scrollTop ?? 0))));
    };
    const other = padSong.current !== songId;
    padSong.current = songId;
    const stopped = ran.current && !running;
    ran.current = running;
    if (kept != null) {
      // Live: the same room before Play, while it counts and plays, and after Stop.
      set(need(Math.max(kept, now?.bottom ?? 0)));
      // A row that comes or goes above the song (the offline line, Hold) takes from this room or gives it back:
      // the words stay where they are, so the scroll isn't touched.
      return box ? watchSize(box, () => set(need(kept), true)) : undefined;
    }
    if (now) set(need(now.bottom));
    else if (other || cut || stopped) set(0);
    // With no playhead here (another song than the band's, follow off) the room stays until the
    // song changes: taking it away at GO would move what is being read.
  }, [ref, now, kept, running, songId]);

  // The first line, lit from the first count. Follow lights it itself when it is on and the song
  // opens on a sung line (FollowArea); otherwise (an intro, follow off) it is lit here.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !mine || !light || resumed) return;
    if (root.querySelector(LIT)) return;
    const el = first(root);
    el?.setAttribute('data-count-first', '');
    return () => el?.removeAttribute('data-count-first');
  });

  // Played again from further down the song: back to its start, clear of the strip (with the light off too).
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !mine || !now) return;
    const el = root.querySelector(`${LIT}, [data-count-first]`) ?? first(root);
    // A score: its first page.
    if (!el) return void (resumed || column(root)?.scrollTo?.({ top: 0 }));
    const box = column(el);
    if (!box) return;
    const r = el.getBoundingClientRect();
    const boxTop = box.getBoundingClientRect().top;
    const top = boxTop + countInCover(box);
    const before = (els: Iterable<Element>) => Array.from(els).filter((e) => e.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && e.textContent?.trim());
    // The chord row looping under these lines pins at the box's top (StageFollow): the line goes under it.
    const row = before(el.closest('section')?.querySelectorAll('[data-chord-row]') ?? []).pop();
    const pinned = row ? Math.max(0, boxTop + row.getBoundingClientRect().height + 4 - top) : 0;
    const bottom = Math.min(box.getBoundingClientRect().bottom, window.innerHeight);
    // Read with the lines after it: on a phone sideways the rows above the song left the first one alone.
    const lines = el.matches('[data-line]') ? Array.from(root.querySelectorAll('[data-line]')).filter((l) => l.textContent?.trim()) : [el];
    const last = lines[Math.min(lines.length - 1, lines.indexOf(el) + AHEAD)] ?? el;
    const ends = Math.max(r.bottom, last.getBoundingClientRect().bottom);
    if (r.top >= top + pinned && ends <= bottom) return;
    // A third of the way down what can be read, as the follow scroll puts it, if the lines after it fit there.
    const room = Math.max(0, bottom - top - (ends - r.top));
    let gap = Math.max(GAP, pinned, room / 3);
    // The section's name (or a line before) across the edge: whole if there is room for it, else out of sight.
    const across = before(root.querySelectorAll('h3, [data-line]')).filter((e) => e !== row).map((e) => e.getBoundingClientRect()).find((e) => r.top - e.top > gap && r.top - e.bottom < gap);
    if (across) gap = r.top - across.top <= Math.max(gap, room) ? r.top - across.top : Math.max(pinned, r.top - across.bottom);
    box.scrollTop = Math.max(0, box.scrollTop + r.top - top - gap);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `first` reads this render's first line
  }, [ref, mine, now, songId, startsAt]);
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
