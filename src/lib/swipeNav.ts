/**
 * Gestures and pedals on the live screen (live v2, plan
 * docs/plans/live-v2-and-feedback.md §L6).
 *
 * - A horizontal swipe on the song = next / previous song, only when the
 *   gesture is clearly horizontal (angle, distance or a quick flick), does
 *   not start at the screen edge (the system's back gesture is there) and
 *   not inside something that scrolls sideways (a wide chord chart) unless
 *   that is already at its end in the swipe's direction (the song's page; in
 *   Live such a touch never changes song: useSwipeNav.ts).
 * - Member: the swipe is a peek (followPeek.ts). Leader: it moves the band,
 *   with a 3 s Undo.
 * - Pedals (← →, Page Up / Page Down): the same step, in every live view.
 *
 * Pure: the caller measures, these decide.
 */

export type Step = 1 | -1;

/** Shortest swipe that counts, px (or this share of the width, whichever is less). */
export const SWIPE_MIN_PX = 64;
export const SWIPE_MIN_SHARE = 0.22;
/** A flick: shorter, but fast. */
export const FLICK_MIN_PX = 36;
export const FLICK_PX_PER_MS = 0.5;
/** The most a swipe may lean off horizontal (degrees). */
export const SWIPE_MAX_ANGLE = 25;
/** Touches starting this close to the left / right edge are the system's (back). */
export const EDGE_PX = 24;
/** Longer than this is a drag (reading, scrolling), never a swipe. */
export const SWIPE_MAX_MS = 900;

export interface SwipeInput {
  /** Start and end of the touch (px, the screen) and how long it lasted (ms). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ms: number;
  /** The screen's (or pane's) width. */
  width: number;
  /**
   * The touch started inside something scrolling sideways: how far it can
   * still go left (to earlier content) and right (later), px. Absent: none.
   */
  scroller?: { left: number; right: number } | null;
  /** Two or more fingers (a pinch): never a swipe. */
  multi?: boolean;
}

const TAN_MAX = Math.tan((SWIPE_MAX_ANGLE * Math.PI) / 180);

/** A finished touch → +1 (next song: swiped to the left), -1 (previous), or null. */
export function classifySwipe(s: SwipeInput): Step | null {
  if (s.multi) return null;
  if (![s.x0, s.y0, s.x1, s.y1, s.ms, s.width].every(Number.isFinite) || s.width <= 0) return null;
  if (s.x0 < EDGE_PX || s.x0 > s.width - EDGE_PX) return null;
  if (s.ms > SWIPE_MAX_MS || s.ms < 0) return null;
  const dx = s.x1 - s.x0;
  const dy = s.y1 - s.y0;
  const dist = Math.abs(dx);
  if (dist === 0 || Math.abs(dy) > dist * TAN_MAX) return null;
  const long = dist >= Math.min(SWIPE_MIN_PX, s.width * SWIPE_MIN_SHARE);
  const flick = dist >= FLICK_MIN_PX && dist / Math.max(1, s.ms) >= FLICK_PX_PER_MS;
  if (!long && !flick) return null;
  const step: Step = dx < 0 ? 1 : -1;
  // Inside a sideways scroller: only once it can't go further that way
  // (swiping left shows later content: the right side must be at its end).
  if (s.scroller) {
    const room = step === 1 ? s.scroller.right : s.scroller.left;
    if (room > 1) return null;
  }
  return step;
}

/** While the touch moves: lock it as horizontal early (stop the page's vertical scroll), or let it go. */
export function lockDirection(dx: number, dy: number): 'x' | 'y' | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 10 && ay < 10) return null;
  return ay > ax * TAN_MAX ? 'y' : 'x';
}

// ── the leader's Undo ────────────────────────────────────────────────────

export const UNDO_MS = 3_000;

export interface SwipeUndo {
  /** The song the band was on before the swipe (setlist index). */
  from: number;
  /** Where the swipe took it. */
  to: number;
  until: number;
}

export const startUndo = (from: number, to: number, now: number, ms = UNDO_MS): SwipeUndo => ({ from, to, until: now + ms });

/** The chip still shows (and Undo still goes back) only in its 3 s, and while the band is still on `to`. */
export const undoLive = (u: SwipeUndo | null, now: number, index: number): u is SwipeUndo => !!u && now < u.until && index === u.to;

// ── pedals ───────────────────────────────────────────────────────────────

/** Page-turner pedals send ← → or Page Up / Page Down. Up / Down and Space stay scrolling. */
export function pedalStep(e: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>): Step | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') return 1;
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') return -1;
  return null;
}

/** Keys typed in a field, or pressed in a sheet over the live screen, are that field's / sheet's. */
export function pedalTargetFree(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return true;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable) return false;
  const layer = el.closest('[role="dialog"]:not([data-bw-page="added"]), [role="alertdialog"], [aria-modal="true"]:not([data-bw-page="added"])');
  return !layer || layer.matches(LIVE);
}

/** Live's own screens: Stage mode, the stage manager's full screen, Song only. */
const LIVE = '[data-bw-stage], [data-regia-full], .bw-song-only';
const MODAL = '[aria-modal="true"]:not([data-bw-page="added"])';
/**
 * The dialogs the person sees, wherever the focus is: a screen still mounted under another one, or a sheet that left,
 * is none of them.
 */
function dialogsSeen(): Element[] {
  const all = [...document.querySelectorAll(MODAL)].filter((m) => m.getClientRects().length > 0);
  if (typeof document.elementsFromPoint !== 'function') return all.filter((m) => m.contains(all[all.length - 1]));
  return all.filter((m) => {
    const r = m.getBoundingClientRect();
    // A message over it isn't a dialog: the first dialog there is.
    const top = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).map((x) => x.closest(MODAL)).find(Boolean);
    return !!top && m.contains(top);
  });
}
/** Under a dialog (another screen of Live, a sheet, a question): a pedal isn't for it. */
export const isUnder = (el: Element): boolean => dialogsSeen().some((m) => !m.contains(el));
/** A sheet or a question is over Live (not the page Live is in): a pedal changes nothing under it. */
export const sheetOverLive = (): boolean => dialogsSeen().some((m) => !m.matches(LIVE) && !m.querySelector(LIVE));

/** The scroller (if any) the touch started in that scrolls sideways, and its room each way. */
export function sidewaysRoom(target: EventTarget | null, stop: Element | null): { left: number; right: number } | null {
  let el = target as HTMLElement | null;
  while (el && el !== stop && el.nodeType === 1) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      const ox = style?.overflowX;
      if (!style || ox === 'auto' || ox === 'scroll') {
        return { left: el.scrollLeft, right: el.scrollWidth - el.clientWidth - el.scrollLeft };
      }
    }
    el = el.parentElement;
  }
  return null;
}
