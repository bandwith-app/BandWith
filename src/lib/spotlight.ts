import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { t } from '@/lib/i18n';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import '@/styles/spotlight.css';

/**
 * "A notification opens the exact spot, lit" (owner, Dec 22).
 *
 * One tap from the Inbox, Home or a push: `push-navigate` opens the screen, then calls
 * askSpot(focus). The screen only marks its elements; this file waits for the one asked for,
 * brings it into the free part of the page, lights it for about two seconds and moves focus to it.
 *
 *   <section {...spot('setlist')}>                a section
 *   <button {...spot('todo', task.id)}>           one item
 *   <li {...spot('song', song.id, 'key')}>        a part of an item (focus.parts)
 *   <div {...spotScope(event.eventId)}>           the page of one gig: its spots are looked for in there only
 *
 *   useSpotLoaded('todo', !loading && !error, eventId)   the list is here, read from the server:
 *                                                 an item not in it is gone (one line says so).
 *                                                 While it is false the wait goes on;
 *                                                 'failed' = not read: the section is lit soon.
 *   useSpotRead('member', loaded, read)           the same for a page that may be open from before:
 *                                                 it is read again for each tap
 *   const ask = useSpotAsk('payout', eventId)     to open a sheet or a tab first
 *   lightSpot(element)                            the screen found it by itself
 *   spotGone('song')                              the screen knows it is gone
 *
 * While an element is lit it carries `data-spotlight` (e2e reads it).
 */
export type SpotKind =
  // Repertoire: a song (parts: what changed), a setlist.
  | 'song'
  | 'setlist'
  // A gig's or rehearsal's page.
  | 'answer' // the reader's own answer buttons
  | 'todo' // id: the to-do
  | 'lineup' // id: the musician's user id
  | 'sub' // id: the deputy request
  | 'details' // parts: what changed ('date', 'time', 'load-in / soundcheck', 'venue', 'title')
  | 'notes' // the notes for the band
  | 'sessionNotes' // what a rehearsal session wrote down
  | 'rider' // the venue's answer
  | 'stage' // the stage manager row
  | 'readiness'
  | 'fee' // the reader's own fee
  | 'payout' // id: the musician's user id
  // Money and quotes (admins).
  | 'transaction'
  | 'quote' // id: 'answer' | 'message' | 'viewed' | 'match'
  // The band.
  | 'files' // parts: the files' ids
  | 'member' // id: the member's user id
  // Sub gigs: a band's request to the reader. id: the request.
  | 'request';

export interface SpotFocus {
  kind: SpotKind;
  id?: string;
  /** Parts of the item that changed (a song's fields, a gig's details): all of them are lit. */
  parts?: string[];
  /** A setlist: how many songs were added. */
  added?: number;
  /** A song somebody asks me to practice (370): it opens with its menu, where that is said. */
  practise?: true;
}

export interface SpotAsk extends SpotFocus {
  /** The page it is on (spotScope), when only one page will do. */
  scope?: string;
  /** Different for every tap, also on the same notification. */
  at: number;
}

/** How long it stays lit. */
export const SPOT_LIT_MS = 2200;
/** How long a page that says nothing is waited for. */
export const SPOT_WAIT_MS = 10_000;
/** How long a page still loading (useSpotLoaded false) is waited for. */
export const SPOT_LOADING_MS = 30_000;
/** How long an item on screen may go on moving before it is lit anyway. */
export const SPOT_REST_MS = 3000;
/** A list that is here but may be about to be read again, or to open a sheet: gone only after this. */
export const SPOT_GRACE_MS = 2500;
/** A list that could not be read is read again after this. */
const SPOT_REREAD_MS = 3000;
/** How long a list that could not be read is waited for: time for one more try, the page's or ours. */
export const SPOT_FAILED_MS = 5000;
const TICK_MS = 100;

/** Marks an element as a spot. */
export const spot = (kind: SpotKind, id?: string | null, part?: string) => ({
  'data-spot': kind,
  ...(id ? { 'data-spot-id': id } : {}),
  ...(part ? { 'data-spot-part': part } : {}),
});
/** Marks the page of one gig (its event id). */
export const spotScope = (id?: string | null) => (id ? { 'data-spot-scope': id } : {});

// ── What is asked for now ────────────────────────────────────────────────
let current: SpotAsk | null = null;
let seq = 0;
let startedAt = 0;
let loadedSince = 0;
/** Since when a list here could not be read: a new try doesn't start it over, only one that lands. */
let failedSince = 0;
/** Where the item was at the last look: lit once it rests. */
let lastTop: number | null = null;
/** Since when it is on screen. */
let foundSince = 0;
/** A tap, a scroll or a key since the ask: the page is the reader's, it is never scrolled under them. */
let touched = false;
let timer: ReturnType<typeof setInterval> | null = null;
let turnOff: (() => void) | null = null;
const listeners = new Set<() => void>();
const goneListeners = new Set<(line: string) => void>();
/** A list: read, not yet, or its read failed. */
export type SpotLoaded = boolean | 'failed';
/** What the pages on screen say of their lists: `kind|scope` → loaded or not. */
const pages = new Map<symbol, { kind: SpotKind; scope?: string; loaded: SpotLoaded }>();

const emit = () => listeners.forEach((l) => l());
/** The urgent pop-up comes up by itself over the page: closing it is not touching the page. */
const inPopup = (e: Event) => e.target instanceof Element && !!e.target.closest('[data-bw-urgent],[data-bw-urgent-backdrop],[data-whats-new]');
/** What comes up by itself over any page: the urgent pop-ups, the cards of a new version. */
const popupUp = () => !!document.querySelector('[data-bw-urgent],[data-whats-new]');
const onTouch = (e: Event) => {
  if (!inPopup(e)) touched = true;
};
const TOUCHES = ['pointerdown', 'wheel', 'keydown', 'touchmove'] as const;

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  TOUCHES.forEach((e) => window.removeEventListener(e, onTouch, true));
  if (current) {
    current = null;
    emit();
  }
}

/** What is asked for now, outside React (musicPlace: its page is still opening). */
export const spotAsked = (): SpotAsk | null => current;

/** Nothing asked for and nothing lit (another notification was tapped). */
export function clearSpot() {
  stop();
  turnOff?.();
  dropMessages(() => true);
}

// Asked for by an account that left: nothing lights for the next one.
onDeviceAccountLeaves(clearSpot);

/** The screen of a notification is open: find its spot and light it. The last one asked for wins. */
export function askSpot(focus: SpotFocus, opts: { scope?: string } = {}) {
  clearSpot();
  current = { ...focus, ...(opts.scope ? { scope: opts.scope } : {}), at: ++seq };
  startedAt = Date.now();
  loadedSince = 0;
  failedSince = 0;
  lastTop = null;
  foundSince = 0;
  touched = false;
  TOUCHES.forEach((e) => window.addEventListener(e, onTouch, { capture: true, passive: true }));
  timer = setInterval(tick, TICK_MS);
  emit();
}

/** A page with a scope answers only what is asked of it: a gig beside the Repertoire leaves the Repertoire's setlist alone. */
const sameAsk = (ask: SpotAsk, kinds: SpotKind | readonly SpotKind[], scope?: string | null) =>
  (Array.isArray(kinds) ? kinds.includes(ask.kind) : ask.kind === kinds) && (!scope || ask.scope === scope);

/** The spot asked for on this screen, until it is lit, gone or given up. `at` changes with every tap. */
export function useSpotAsk(kinds: SpotKind | readonly SpotKind[], scope?: string | null): SpotAsk | null {
  const ask = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
  return ask && sameAsk(ask, kinds, scope) ? ask : null;
}

/** Whether this screen's list is here, read from the server: an item asked for that isn't in it is gone. */
export function useSpotLoaded(kind: SpotKind, loaded: SpotLoaded, scope?: string | null) {
  const key = useRef<symbol | null>(null);
  key.current ??= Symbol(kind);
  useEffect(() => {
    const k = key.current!;
    pages.set(k, { kind, loaded, ...(scope ? { scope } : {}) });
    return () => {
      pages.delete(k);
    };
  }, [kind, loaded, scope]);
}

/**
 * useSpotLoaded for a page that may be on screen from before, with an older list: it is read again
 * for each ask, and says "loaded" once that read landed. `read` answers whether it did.
 */
export function useSpotRead(kind: SpotKind, loaded: boolean, read: () => Promise<boolean>, scope?: string | null, key?: string | null) {
  const at = useSpotAsk(kind, scope)?.at ?? 0;
  const want = useRef(0);
  if (at) want.current = at;
  const [readFor, setReadFor] = useState(0);
  const [failedFor, setFailedFor] = useState(0);
  const readNow = useRef(read);
  readNow.current = read;
  useEffect(() => {
    if (!at) return;
    let on = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    // Failed, or another read took its place: once more, while it is asked for.
    const go = () =>
      void readNow.current().then((ok) => {
        if (!on) return;
        if (ok) setReadFor(at);
        else {
          setFailedFor(at);
          again = setTimeout(go, SPOT_REREAD_MS);
        }
      });
    go();
    return () => {
      on = false;
      clearTimeout(again);
    };
  }, [at, key]);
  const failed = !!want.current && failedFor >= want.current;
  useSpotLoaded(kind, (loaded && readFor >= want.current) || (failed && 'failed'), scope);
}

// ── Gone ─────────────────────────────────────────────────────────────────
/** The one line for an item that is no longer there. */
export function spotGoneLine(kind: SpotKind): string {
  switch (kind) {
    case 'todo':
      return t('This to-do is no longer there.');
    case 'song':
      return t('This song is no longer in the repertoire.');
    case 'setlist':
      return t('This setlist is no longer there.');
    case 'lineup':
    case 'sub':
    case 'payout':
      return t('This person is no longer in the lineup.');
    case 'member':
      return t('This person is no longer in the band.');
    case 'transaction':
      return t('This entry is no longer there.');
    case 'files':
      return t('This file is no longer there.');
    default:
      return t('What this notification was about is no longer there.');
  }
}
/** Shows the line (AuthenticatedApp's toast). */
export function onSpotGone(show: (line: string) => void): () => void {
  goneListeners.add(show);
  return () => {
    goneListeners.delete(show);
  };
}
/** The screen knows the item asked for is gone: the line shows, the nearest section is lit. */
export function spotGone(kind: SpotKind) {
  if (current?.kind !== kind) return;
  const ask = current;
  stop();
  goneListeners.forEach((show) => show(spotGoneLine(kind)));
  const near = spotElements({ kind: ask.kind, scope: ask.scope });
  if (near.length) light(near, () => near, !touched);
}

// ── Finding it ───────────────────────────────────────────────────────────
/** Safari before 17.4 has no checkVisibility. */
const drawn = (el: HTMLElement) => {
  if (typeof el.checkVisibility === 'function') return el.checkVisibility();
  for (let e: HTMLElement | null = el; e; e = e.parentElement) if (getComputedStyle(e).display === 'none') return false;
  return true;
};
const onScreen = (el: HTMLElement) => !el.closest('[hidden],[inert],[aria-hidden="true"]') && drawn(el);

function spotElements(ask: { kind: SpotKind; id?: string; parts?: string[]; scope?: string }): HTMLElement[] {
  const roots: ParentNode[] = ask.scope
    ? [...document.querySelectorAll<HTMLElement>('[data-spot-scope]')].filter((r) => r.dataset.spotScope === ask.scope)
    : [document];
  const mark = `[data-spot="${ask.kind}"]`;
  const all = roots
    .flatMap((r) => [...(r instanceof HTMLElement && r.matches(mark) ? [r] : []), ...r.querySelectorAll<HTMLElement>(mark)])
    .filter(onScreen)
    // With no page asked for, what is on a gig's page (or a quote's) is not it.
    .filter((el) => ask.scope || !el.closest('[data-spot-scope]'));
  const own = all.filter((el) => (ask.id ? el.dataset.spotId === ask.id : !el.dataset.spotId));
  const parts = own.filter((el) => el.dataset.spotPart && ask.parts?.includes(el.dataset.spotPart));
  if (parts.length) return parts;
  return own.filter((el) => !el.dataset.spotPart).slice(0, 1);
}

/** The page is gone with a timer still going (a test file that ended): nothing left to look at. */
const noPage = () => typeof document === 'undefined';

function tick() {
  if (noPage()) return clearInterval(timer!);
  const ask = current;
  if (!ask) return stop();
  // The urgent pop-up has the page dimmed and the focus: the light waits until it is closed.
  if (popupUp()) {
    startedAt += TICK_MS;
    if (failedSince) failedSince += TICK_MS;
    if (loadedSince) loadedSince += TICK_MS;
    lastTop = null;
    return;
  }
  const now = Date.now();
  const found = spotElements(ask);
  if (found.length) {
    // Still sliding in, or pushed down by what loads above it: once it rests.
    const top = Math.round(found[0].getBoundingClientRect().top);
    foundSince ||= now;
    if (lastTop !== top && now - foundSince < SPOT_REST_MS) {
      lastTop = top;
      return;
    }
    lastTop = null;
    stop();
    light(found, () => spotElements(ask), !touched);
    return;
  }
  lastTop = null;
  foundSince = 0;
  const said = [...pages.values()].filter((p) => sameAsk(ask, p.kind, p.scope));
  const loaded = said.length > 0 && said.every((p) => p.loaded === true);
  if (!loaded) loadedSince = 0;
  else loadedSince ||= now;
  if (loaded) failedSince = 0;
  else if (said.some((p) => p.loaded === 'failed')) failedSince ||= now;
  // With no signal a list may just be old: never called gone.
  const offline = !getIsNetworkOnline();
  if (loaded && now - loadedSince >= SPOT_GRACE_MS && !offline) return spotGone(ask.kind);
  // A list that took long still has its grace: a sheet to open, or the line to say.
  if (loaded && now - loadedSince < SPOT_GRACE_MS) return;
  // Nothing more will come: an old list with no signal, or one that could not be read.
  const over = loaded || (!!failedSince && now - failedSince >= (offline ? SPOT_GRACE_MS : SPOT_FAILED_MS));
  if (!over && now - startedAt < (said.length ? SPOT_LOADING_MS : SPOT_WAIT_MS)) return;
  // No claim, just the nearest section.
  stop();
  const near = spotElements({ kind: ask.kind, scope: ask.scope });
  if (near.length) light(near, () => near, !touched);
}

// ── Lighting it ──────────────────────────────────────────────────────────
/** Lights an element the screen found by itself (or several parts of it). Ends what was asked for. */
export function lightSpot(target: HTMLElement | readonly HTMLElement[]) {
  const els = Array.isArray(target) ? [...(target as readonly HTMLElement[])] : [target as HTMLElement];
  const move = !touched || !current;
  stop();
  if (els.length) light(els, () => els, move);
}

function light(first: HTMLElement[], again: () => HTMLElement[], move: boolean) {
  turnOff?.();
  let lit: HTMLElement[] = [];
  let moved = !move;
  // Not yet in sight nor in focus: an open pop-up keeps both until it is closed.
  let waiting = move;
  const dark = (el: HTMLElement) => {
    el.removeAttribute('data-spotlight');
    el.removeAttribute('data-spotlight-flat');
  };
  const show = (els: HTMLElement[]) => {
    lit.filter((el) => !els.includes(el)).forEach(dark);
    els.forEach((el) => {
      if (el.hasAttribute('data-spotlight')) return;
      if (/^0(px|%)?$/.test(getComputedStyle(el).borderTopLeftRadius || '0px')) el.setAttribute('data-spotlight-flat', '');
      el.setAttribute('data-spotlight', el.dataset.spot || 'on');
    });
    lit = els;
  };
  const mine = (e: Event) => {
    if (!inPopup(e)) moved = true;
  };
  const arrive = (el: HTMLElement) => {
    waiting = false;
    bringIntoView(el);
    liftMessages(el, again);
    giveFocus(el);
  };
  if (move && !popupUp()) arrive(first[0]);
  show(first);
  TOUCHES.forEach((e) => window.addEventListener(e, mine, { capture: true, passive: true }));
  // Drawn again meanwhile (its list was read again): the new element is lit, and stays in sight.
  // The urgent pop-up over it: nothing moves, and its two seconds wait until it is closed.
  let left = SPOT_LIT_MS;
  const keep = setInterval(() => {
    if (noPage()) return clearInterval(keep);
    if (popupUp()) return;
    left -= TICK_MS;
    if (left <= 0) return turnOff?.();
    const els = lit.every((el) => el.isConnected) ? lit : again();
    if (!els.length) return;
    const redrawn = els !== lit;
    show(els);
    if (moved) return;
    if (waiting) return arrive(els[0]);
    bringIntoView(els[0]);
    liftMessages(els[0], again);
    // The one with the focus went away with the old drawing.
    if (redrawn && (!document.activeElement || document.activeElement === document.body)) giveFocus(els[0]);
  }, TICK_MS);
  turnOff = () => {
    clearInterval(keep);
    TOUCHES.forEach((e) => window.removeEventListener(e, mine, true));
    lit.forEach(dark);
    lit = [];
    turnOff = null;
  };
}

/** What covers this point of the page (a header, a bar), if it isn't the element. */
function coverAt(el: HTMLElement, x: number, y: number): DOMRect | null {
  let hit = document.elementFromPoint?.(x, y) as HTMLElement | null;
  if (!hit || el.contains(hit) || hit.contains(el)) return null;
  // The bar itself, not the button of it under the point.
  let bar: HTMLElement = hit;
  while (hit && !hit.contains(el)) {
    if (/fixed|sticky|absolute/.test(getComputedStyle(hit).position)) bar = hit;
    hit = hit.parentElement;
  }
  const r = bar.getBoundingClientRect();
  // Over the whole page (a sheet, a scrim): scrolling can't get out from under it.
  return r.height >= window.innerHeight * 0.9 ? null : r;
}

function scrollerOf(el: HTMLElement): HTMLElement | null {
  let s = el.parentElement;
  while (s && !(/(auto|scroll)/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1)) s = s.parentElement;
  return s;
}

/** The part of the screen a page scrolls in. */
function roomOf(scroller: HTMLElement | null): { top: number; bottom: number } {
  const box = scroller?.getBoundingClientRect();
  return box?.height ? { top: Math.max(box.top, 0), bottom: Math.min(box.bottom, window.innerHeight) } : { top: 0, bottom: window.innerHeight };
}

const CONTROLS = 'button,a[href],input,textarea,select,[role="button"],[role="switch"],[role="checkbox"]';
/** Seen, and moved by this scroller: not hidden, not stuck to an edge, not in a list that scrolls by itself. */
function scrollsWith(el: HTMLElement, scroller: HTMLElement): boolean {
  if (scrollerOf(el) !== scroller) return false;
  for (let e: HTMLElement | null = el; e && e !== scroller; e = e.parentElement) {
    const css = getComputedStyle(e);
    if (css.visibility === 'hidden' || css.opacity === '0' || /fixed|sticky/.test(css.position)) return false;
  }
  return true;
}

/** Into the part of the page no header or bar covers. Left alone when it is all there already. */
function bringIntoView(el: HTMLElement) {
  // A bar stuck to an edge is always there: scrolling only moves the page away behind it.
  if (el.hasAttribute('data-spot-inset')) return;
  const GAP = 16;
  const scroller = scrollerOf(el);
  // The part of the screen it scrolls in: half of it in the Duo's Laptop pose.
  const room = () => roomOf(scroller);
  const covers = () => {
    const { top, bottom } = room();
    const r = el.getBoundingClientRect();
    const [y1, y2] = [Math.max(r.top, 0) + 2, Math.min(r.bottom, window.innerHeight) - 2];
    // The middle and both ends, at five heights: a player in a corner covers only one of them, and the
    // Duo's bar fits between the middle of a row and its bottom.
    const over = [0, 1, 0.5, 0.25, 0.75]
      .map((part) => y1 + (y2 - y1) * part)
      .flatMap((y) => [0.5, 0.06, 0.94].map((x) => coverAt(el, r.left + r.width * x, y)))
      .filter((c) => c !== null);
    // A bar as tall as the row covers both: which side it is on is the bar's own place on screen.
    const high = (c: DOMRect) => c.top + c.bottom < top + bottom;
    const above = over.filter(high).sort((a, b) => b.bottom - a.bottom);
    const below = over.filter((c) => !high(c)).sort((a, b) => a.top - b.top);
    return { r, top, bottom, above: above[0], below: below[0] };
  };
  // A page that scrolls across the Duo's Laptop fold: whole on one side of it, above first. Where it
  // would not be all in view (the page's end, a head over it), it stays as it was.
  const offFold = () => {
    const root = document.documentElement;
    if (!scroller || root.dataset.bwPosture !== 'tabletop') return;
    const css = getComputedStyle(root);
    const fold = parseFloat(css.getPropertyValue('--bw-fold-top'));
    const end = fold + parseFloat(css.getPropertyValue('--bw-fold-height'));
    if (!(end > fold)) return;
    const whole = () => {
      const c = covers();
      return !c.above && !c.below && c.r.top >= c.top && c.r.bottom <= c.bottom && (c.r.bottom <= fold || c.r.top >= end);
    };
    const start = scroller.scrollTop;
    const { r } = covers();
    if (r.bottom > fold && r.top < end) {
      const placed = [r.bottom - (fold - GAP / 2), r.top - (end + GAP)].some((by) => {
        scroller.scrollTop = start + by;
        return whole();
      });
      if (!placed) {
        scroller.scrollTop = start;
        return;
      }
    } else if (!whole()) return;
    // What the person does next (the reply under the client's message) is off the fold too, when the
    // page can move a little more with the item still whole. The shorter way of the two.
    const area = scroller.getBoundingClientRect();
    // It scrolls on one side only, or the keyboard is over the fold: nothing lies across it.
    if (area.top >= fold || Math.min(area.bottom, window.innerHeight) <= end) return;
    const across = () =>
      [...scroller.querySelectorAll<HTMLElement>(CONTROLS)].flatMap((c) => {
        const box = c.getBoundingClientRect();
        const there = box.width > 1 && box.height > 1 && box.right > area.left && box.left < area.right && box.bottom > fold && box.top < end;
        return there && box.height < fold && scrollsWith(c, scroller) ? [box] : [];
      });
    const from = scroller.scrollTop;
    const ways = [
      (over: DOMRect[]) => Math.max(...over.map((c) => c.bottom)) - (fold - GAP / 2),
      (over: DOMRect[]) => Math.min(...over.map((c) => c.top)) - (end + GAP / 2),
    ].flatMap((by) => {
      scroller.scrollTop = from;
      for (let i = 0; i < 6 && whole(); i++) {
        const over = across();
        if (!over.length) return [scroller.scrollTop];
        const was = scroller.scrollTop;
        scroller.scrollTop = was + by(over);
        if (scroller.scrollTop === was) break;
      }
      return [];
    });
    scroller.scrollTop = ways.sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0] ?? from;
  };
  const now = covers();
  const { top, bottom } = now;
  if (now.r.top >= top && now.r.bottom <= bottom && !now.above && !now.below) return offFold();
  const tall = now.r.height > (bottom - top) * 0.55;
  // Tall and already at its top: nothing better to show.
  if (tall && now.r.top >= top && now.r.top < top + (bottom - top) / 3 && !now.above) return;
  el.scrollIntoView?.({ block: tall ? 'start' : 'center', behavior: 'instant' as ScrollBehavior });
  if (!scroller) return;
  // Measured again: an outer page may have moved the area itself.
  const { r, above, below, ...area } = covers();
  if (above) scroller.scrollTop -= Math.max(above.bottom, area.top) + GAP - r.top;
  else if (below && !tall) {
    scroller.scrollTop += r.bottom - (Math.min(below.top, area.bottom) - GAP);
    // No room for all of it between the head and the bar: its first lines, not its last.
    const up = covers();
    const edge = Math.max(up.above?.bottom ?? up.top, up.top);
    if (up.above || up.r.top < edge) scroller.scrollTop -= edge + GAP - up.r.top;
  }
  offFold();
}

const LIFT = '--bw-toast-lift';
/** The messages raised now: their words then, and whether the item is still on screen. */
const lifted = new Map<HTMLElement, { words: string; there: () => boolean }>();
let watch: ReturnType<typeof setInterval> | null = null;
/** What a message says, without its countdown (a delete's Undo): each second is not another message. */
const wordsOf = (m: HTMLElement) => (m.textContent ?? '').replace(/\d+/g, '');
function dropMessages(which: (m: HTMLElement, was: { words: string; there: () => boolean }) => boolean) {
  lifted.forEach((was, m) => {
    if (!which(m, was)) return;
    m.style.removeProperty(LIFT);
    lifted.delete(m);
  });
  if (lifted.size || !watch) return;
  clearInterval(watch);
  watch = null;
}
/** Where the bars at the bottom of the screen begin: a message never goes over them. The Duo's laptop pose has the hinge. */
function footOf(bottom: number): number {
  if (document.documentElement.dataset.bwPosture === 'tabletop') return 0;
  return Math.min(bottom, ...[...document.querySelectorAll<HTMLElement>('.bw-nav-bar,.bw-mini-player,.bw-ed-answer-bar,.bw-ed-primary-bar')]
    .map((bar) => bar.getBoundingClientRect())
    .filter((bar) => bar.height > 0 && bar.top > bottom / 2)
    .map((bar) => bar.top));
}
/**
 * A message still over the item (the last row of a page: nothing left to scroll) goes just above it,
 * and stays there once the light is out: it never jumps back over what was just shown. Back to its own
 * place when it says something else (the next message takes the same element) or the item's page is left.
 * index.css adds the lift to the message's own place.
 */
function liftMessages(el: HTMLElement, again: () => HTMLElement[]) {
  const GAP = 8;
  const r = el.getBoundingClientRect();
  const { top, bottom } = roomOf(scrollerOf(el));
  // A whole section: its top is what shows.
  if (r.height > (bottom - top) * 0.55) return;
  let floor: number | null = null;
  [...document.querySelectorAll<HTMLElement>('.bw-toast')]
    .map((m) => {
      const at = m.getBoundingClientRect();
      const up = parseFloat(m.style.getPropertyValue(LIFT)) || 0;
      return { m, up, at, top: at.top + up, bottom: at.bottom + up };
    })
    .sort((a, b) => b.bottom - a.bottom)
    .forEach(({ m, up, at, ...own }) => {
      const over = at.right > r.left && at.left < r.right && own.bottom > r.top && own.top < r.bottom;
      // The one above a lifted one (a delete's Undo) goes up with it.
      const edge: number | null = floor ?? (over ? r.top - GAP : null);
      const want = edge === null ? 0 : Math.max(0, Math.round(own.bottom - edge));
      // No room above: under it, if there is room (a phone on its side, the date at the page's top).
      // Else the page went up and down between the head and the message. Neither: its own place.
      const under = Math.round(own.bottom - (r.bottom + GAP + (own.bottom - own.top)));
      const lift = own.top - want >= top ? want : floor === null && under < 0 && own.bottom - under <= footOf(bottom) - GAP ? under : 0;
      if (!lift) return dropMessages((one) => one === m);
      if (lift !== up) m.style.setProperty(LIFT, `${lift}px`);
      lifted.set(m, { words: wordsOf(m), there: () => again().some((e) => e.isConnected && onScreen(e)) });
      floor = own.top - lift - GAP;
    });
  if (!lifted.size) return;
  watch ??= setInterval(() => dropMessages((m, was) => noPage() || !m.isConnected || wordsOf(m) !== was.words || !was.there()), TICK_MS);
}

const FOCUSABLE = 'button,a[href],[tabindex],summary';
/** For screen readers: on the item, or on the action inside it marked `data-spot-focus`. Never opens the keyboard. */
function giveFocus(el: HTMLElement) {
  const action = [el.matches(FOCUSABLE) ? el : null, el.querySelector<HTMLElement>('[data-spot-focus]'), el.closest<HTMLElement>('button,a[href]')]
    // Turned off (no signal): it can't take the focus, the item does.
    .find((a) => a && !a.matches(':disabled'));
  const target = action ?? el;
  if (target.matches('input,textarea,select')) return;
  if (!action) {
    target.setAttribute('tabindex', '-1');
    target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
  }
  oneFrame(target);
  target.focus({ preventScroll: true });
}

/** The last thing used was a key: the frame of the focus is what shows where they are, also once the light is out. */
let byKey = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => { byKey = true; }, true);
  window.addEventListener('pointerdown', () => { byKey = false; }, true);
}
export const usesKeys = () => byKey;

/** The light is the frame: the one of the focus shows from the first key used, as always. */
function oneFrame(target: HTMLElement) {
  if (byKey) return;
  target.setAttribute('data-spot-quiet', '');
  const own = () => {
    target.removeAttribute('data-spot-quiet');
    target.removeEventListener('blur', own);
    window.removeEventListener('keydown', own, true);
  };
  target.addEventListener('blur', own);
  window.addEventListener('keydown', own, true);
}
