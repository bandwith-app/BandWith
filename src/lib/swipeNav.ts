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
export const undoLive = <U extends SwipeUndo>(u: U | null, now: number, index: number): u is U => !!u && now < u.until && index === u.to;

// ── pedals ───────────────────────────────────────────────────────────────

/** Page-turner pedals send ← → or Page Up / Page Down. Up / Down and Space stay scrolling. */
export function pedalStep(e: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>): Step | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') return 1;
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') return -1;
  return null;
}

// While the band is counted in, or a line is being picked for a note, a pedal rests: nothing moves (12-26).
let resting = 0;
/** Pedals rest until the answer is called. */
export function restPedals(): () => void {
  resting++;
  let on = true;
  return () => {
    if (on) resting--;
    on = false;
  };
}
/** What a pedal may send: the arrows, Page Up / Down, Space. */
const PEDAL_KEYS = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' '];
// One listener, there before any screen's own: none of them has to know.
if (typeof window !== 'undefined')
  window.addEventListener('keydown', (e) => {
    if (!resting || e.altKey || e.ctrlKey || e.metaKey || !PEDAL_KEYS.includes(e.key)) return;
    // What is typed is typed, Space on a button presses it, arrows on tabs or a slider are theirs.
    if (e.target instanceof Element && (e.target.matches('input, textarea, select, [contenteditable="true"]') || e.target.closest(e.key === ' ' ? 'button, a[href], [role="button"]' : OWN_ARROWS))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

/** Controls that move with the arrows themselves. */
export const OWN_ARROWS = '[role="tablist"],[role="slider"],[role="menu"],[role="listbox"],[role="radiogroup"]';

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
/** The layer something is drawn in: the nearest thing around it that is fixed over the page. */
function layerOf(el: Element): Element {
  let at: Element = el;
  while (at.parentElement && at.parentElement !== document.body && getComputedStyle(at).position !== 'fixed') at = at.parentElement;
  return at;
}

/** Looked for here and there on a surface: five rows of three. */
const ACROSS = [0.2, 0.5, 0.8];
const DOWN = [0.1, 0.3, 0.5, 0.7, 0.9];

/**
 * The one rule for "this is what is being read": what is on screen, not what says it is a dialog. A layer drawn over
 * another one (Live in Laptop pose over the screen it came from, the floor wedge, a sheet, whatever comes next)
 * covers it, and only the pages that are seen are a pedal's.
 */
export function isUnder(el: Element, view: Element = el): boolean {
  if (typeof document.elementsFromPoint !== 'function') return dialogsSeen().some((m) => !m.contains(el));
  const layer = layerOf(el);
  const [a, b] = [el.getBoundingClientRect(), view.getBoundingClientRect()];
  const [left, right] = [Math.max(a.left, b.left, 0), Math.min(a.right, b.right, window.innerWidth)];
  const [top, bottom] = [Math.max(a.top, b.top, 0), Math.min(a.bottom, b.bottom, window.innerHeight)];
  if (right <= left || bottom <= top) return true;
  const seen = DOWN.some((y) => ACROSS.some((x) => {
    const on = document.elementsFromPoint(left + (right - left) * x, top + (bottom - top) * y)[0];
    return !!on && layer.contains(on);
  }));
  // A sheet that leaves part of them in sight is over them all the same; a dialog that lies under them isn't.
  return !seen || dialogsSeen().some((m) => !m.contains(el) && !coveredBy(m, layer));
}
/** In the middle of `m`, this other layer comes first. */
function coveredBy(m: Element, layer: Element): boolean {
  if (m.contains(layer)) return false;
  const r = m.getBoundingClientRect();
  const first = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((x) => m.contains(x) || layer.contains(x));
  return !!first && !m.contains(first);
}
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
