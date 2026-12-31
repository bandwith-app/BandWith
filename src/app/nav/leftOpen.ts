import { useEffect, useLayoutEffect, useRef } from 'react';
import { useIsPresent } from 'motion/react';
import { layerIn, topOf, type LayerId, type NavState } from './navModel';
import { hubCovered, useNavOptional, type Nav } from './useNav';

/**
 * Back returns to what was open, not only to its page. A page another one takes the place of (a notification
 * over a song, a member, a contract) leaves the screen, and what the person had open in it lives in that page:
 * it came back on its list, or with the first row open (walk 11, K3).
 *
 * What a page has open is written down here under the key of its opening (navModel's `Layer.key`) as long as
 * it is in front, and opened again once that same opening is back in front. Opened anew, from the menu or a
 * notification, a page has another key, and starts as it always does. The stack knows nothing of this.
 */
interface Left {
  value: unknown;
  /** Whose it was (the band's id): another band's page never looks for it. */
  scope?: string | null;
}
const left = new Map<number, Map<string, Left>>();

const put = (key: number, name: string, kept: Left) => {
  const page = left.get(key) ?? new Map<string, Left>();
  page.set(name, kept);
  left.set(key, page);
};

/** The key of `id`'s opening while the person sees it (alone, or beside the detail on two columns), else null. */
export function keyInFront(nav: Pick<Nav, 'twoPane'>, state: NavState, id: LayerId): number | null {
  const top = topOf(state);
  const layer = layerIn(top, id);
  if (!layer || (layer !== top.over && hubCovered(nav, top, id)) || (top.over && layer !== top.over)) return null;
  if (layer === top.aside && !nav.twoPane.current) return null;
  return layer.key;
}

export interface LeftOpenOptions<T> {
  /** Whose it is: the band's id. */
  scope?: string | null;
  /** What `open` needs was read. */
  ready?: boolean;
  /** A part of the list (its tab, its search), not a page of its own: it doesn't wait for the gig beside the list to go. */
  inList?: boolean;
  /** Whether two are the same, when they aren't plain ids. */
  same?: (a: T, b: T) => boolean;
}

/**
 * `value`: what is open in the page `id` (null: nothing, or only what opened by itself), written down while it is
 * in front. Back there, `open` opens it again, unless something else was opened meanwhile.
 */
export function useLeftOpen<T>(id: LayerId, name: string, value: T | null, open: (was: T) => void, { scope = null, ready = true, inList = false, same = Object.is }: LeftOpenOptions<T> = {}): void {
  const nav = useNavOptional();
  // A page fading out (AnimatePresence) is not the opening in front: it wrote what it had open under the key of the
  // one taking its place, which then opened it (the Quotes list asked for over a quote showed the quote, on a phone).
  const present = useIsPresent();
  const key = nav && present ? keyInFront(nav, nav.state, id) : null;
  const latest = useRef({ open, same });
  latest.current = { open, same };
  const top = nav?.top;
  /** A gig or a chat opened since is where it would open: it waits beneath. */
  const waits = !ready || (!inList && !!top?.detail && !top.detail.own && top.detail.key !== key);
  /** The opening in front, what was open as it came, and whether that was settled. */
  const at = useRef<{ key: number; found: T | null; settled: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!nav) return;
    if (key === null) {
      at.current = null;
      return;
    }
    // Another page is asked for already: what closes on the way isn't closed by the person.
    if (nav.now() !== nav.state) return;
    if (at.current?.key !== key) at.current = { key, found: value, settled: false };
    const here = at.current;
    const eq = (a: T | null, b: T | null) => a === b || (a !== null && b !== null && latest.current.same(a, b));
    if (!here.settled) {
      const was = left.get(key)?.get(name);
      const wanted = (was?.value ?? null) as T | null;
      if (wanted !== null && !eq(wanted, value) && eq(value, here.found)) {
        if (waits || (was!.scope ?? null) !== scope) return;
        here.settled = true;
        latest.current.open(wanted);
        return;
      }
      here.settled = true;
    }
    put(key, name, { value, scope });
  }, [nav, key, name, value, scope, waits]);
}

/** Members shows its list: asked for by a notification while somebody's page covered it. */
export const MEMBERS_LIST = 'bw:members-list';

/** The page in front has something of the person's open in it (`names`). */
export const hasLeftOpen = (nav: Nav, id: LayerId, names: readonly string[]): boolean => {
  const key = keyInFront(nav, nav.now(), id);
  const page = key === null ? undefined : left.get(key);
  return !!page && names.some((n) => (page.get(n)?.value ?? null) !== null);
};

const layers = (p: ReturnType<typeof topOf>) => [p.over, p.under, p.hub, p.detail, p.aside];

/** Resume says itself what to open in the place it brings back (musicPlace.ts). */
export const forgetLeft = (state: NavState): void => layers(topOf(state)).forEach((l) => l && left.delete(l.key));

const SCROLL = 'scroll ';
/** On what scrolls in a page: whose page it is (its layer), and what it shows. */
export const leftScroll = (id: LayerId, what: string) => ({ 'data-left-scroll': `${id} ${what}` });
const layerOf = (mark: string) => mark.slice(0, mark.indexOf(' ')) as LayerId;

interface LeftScroll {
  at: number;
  /** How tall it was: drawn again up to there, nothing more comes in over the place. */
  tall: number;
}
/** How long a page may take to be read and drawn again; and how long its place is held after, while it settles. */
const DRAWN_MS = 6000;
const HOLD_MS = 400;

const keysInFront = (nav: Nav, state: NavState) =>
  layers(topOf(state))
    .filter((l) => !!l && keyInFront(nav, state, l.id) === l.key)
    .map((l) => l!.key);

const WORDS = 'repertoire words';
/** The person's hand, or something asked for from a notification. */
const TOUCHED = ['pointerdown', 'wheel', 'touchstart', 'keydown', 'bw-device-back', 'push-navigate'] as const;

interface TurnedScroll extends LeftScroll {
  /** Whose opening it is of. */
  key: number;
  /** The list was scrolled away from the row open beside it, or read alone with none open: its place stays. */
  away: boolean;
  when: number;
}

/** The row open beside the list (or, one column again, the part that was: Money), and whether it is in sight. */
const litIn = (el: HTMLElement) => {
  const lit = el.querySelector<HTMLElement>('[aria-current="true"], [data-was-beside]');
  if (!lit) return null;
  const [row, box] = [lit.getBoundingClientRect(), el.getBoundingClientRect()];
  return { lit, row, box, seen: row.top >= box.top - 1 && row.bottom <= box.bottom + 1 };
};

/** No row is lit in it and no row's page is open over it (one page at a time). Read from what is drawn, not from where:
 *  at the turn the screen has its new size already and the pages still the old one's places. */
const readAlone = (el: HTMLElement, id: LayerId) =>
  !litIn(el) && ![...document.querySelectorAll<HTMLElement>(`[data-left-scroll^="${id} "]`)].some((o) => !o.dataset.leftScroll!.startsWith(`${id} list`) && o.getClientRects().length);

/**
 * The tablet turned, the Duo folded or opened (`shape`): some lists are drawn anew for the other shape, and started
 * from their top, far from the row open beside them. As far down as it was, in proportion (rows are wider or narrower).
 * A song's words keep their own place, by the line.
 */
function useScrollOnTurn(nav: Nav, shape: string | null): void {
  const { state } = nav;
  const places = useRef(new Map<string, TurnedScroll>());
  /** The lists scrolled away from their open row, and which row it was; and how far down each is. Read as they scroll: at
   *  the turn the screen has its new size already, and a taller one has pulled the list down. */
  const away = useRef(new WeakMap<HTMLElement, Element>());
  const down = useRef(new WeakMap<HTMLElement, LeftScroll & { mark: string; when: number; words: string }>());
  useEffect(() => {
    const timers = new Map<HTMLElement, number>();
    const scrolled = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLElement) || !el.dataset.leftScroll || el.dataset.leftScroll.startsWith(WORDS)) return;
      window.clearTimeout(timers.get(el));
      timers.set(el, window.setTimeout(() => {
        timers.delete(el);
        if (!el.isConnected) return;
        down.current.set(el, { at: el.scrollTop, tall: el.scrollHeight, mark: el.dataset.leftScroll!, when: Date.now(), words: el.textContent! });
        const found = litIn(el);
        if (found && !found.seen) away.current.set(el, found.lit);
        else away.current.delete(el);
      }, 150));
    };
    document.addEventListener('scroll', scrolled, { capture: true, passive: true });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      document.removeEventListener('scroll', scrolled, true);
    };
  }, []);
  /** Nobody touched the screen since the last turn: a device opening passes through more than one shape, and the place
   *  read is still the one before them all. */
  const untouched = useRef(false);
  useEffect(() => {
    const touch = () => void (untouched.current = false);
    TOUCHED.forEach((k) => window.addEventListener(k, touch, { capture: true, passive: true }));
    return () => TOUCHED.forEach((k) => window.removeEventListener(k, touch, true));
  }, []);
  const last = useRef(shape);
  if (last.current !== shape) {
    last.current = shape;
    const here = layers(topOf(state));
    for (const [mark, was] of places.current) if (!here.some((l) => l?.key === was.key)) places.current.delete(mark);
    for (const el of document.querySelectorAll<HTMLElement>('[data-left-scroll]')) {
      const mark = el.dataset.leftScroll!;
      const layer = layerIn(topOf(state), layerOf(mark));
      if (!layer || mark.startsWith(WORDS)) continue;
      const had = places.current.get(mark);
      if (had && untouched.current) continue;
      const said = down.current.get(el);
      const read = said?.mark === mark ? said : undefined;
      // One hidden under what is open on this shape keeps the place it had, or was scrolled to since.
      if (!el.getClientRects().length) {
        if (had && read && read.when > had.when) places.current.set(mark, { ...had, at: read.at, tall: read.tall, when: read.when, away: away.current.get(el)?.matches('[aria-current="true"]') ?? had.away });
        continue;
      }
      // As last scrolled, if it holds the same things since: at the turn the taller screen has pulled it down already, or
      // the search the keyboard is on has pulled it up. Longer or shorter (a search cleared, rows that came): as it is now.
      const same = read?.words === el.textContent! ? read : null;
      places.current.set(mark, {
        key: layer.key,
        at: same ? same.at : el.scrollTop,
        tall: same ? same.tall : el.scrollHeight,
        when: Date.now(),
        away: away.current.get(el)?.matches('[aria-current="true"]') ?? readAlone(el, layer.id),
      });
    }
    untouched.current = true;
  }
  const drawn = useRef(shape);
  useEffect(() => {
    if (drawn.current === shape) return;
    drawn.current = shape;
    let frame = 0;
    const began = Date.now();
    const look = () => {
      for (const el of document.querySelectorAll<HTMLElement>('[data-left-scroll]')) {
        const mark = el.dataset.leftScroll!;
        const was = places.current.get(mark);
        if (mark.startsWith(WORDS) || !el.getClientRects().length) continue;
        if (was?.at) el.scrollTop = Math.round((was.at / was.tall) * el.scrollHeight);
        const lit = litIn(el);
        if (!lit || lit.seen) continue;
        if (was?.away) {
          // Away in the list drawn for this shape too.
          away.current.set(el, lit.lit);
          continue;
        }
        const { row, box } = lit;
        el.scrollTop += row.top - box.top - (box.height - row.height) / 2;
      }
      frame = Date.now() - began < HOLD_MS ? requestAnimationFrame(look) : 0;
    };
    look();
    const stop = () => cancelAnimationFrame(frame);
    TOUCHED.forEach((k) => window.addEventListener(k, stop, { capture: true, passive: true }));
    return () => {
      stop();
      TOUCHED.forEach((k) => window.removeEventListener(k, stop, true));
    };
  }, [shape]);
}

/** The place in the scroll of every list and page marked with `leftScroll`. Once, by AuthenticatedApp. */
export function useLeftScroll(nav: Nav, shape: string | null = null): void {
  useScrollOnTurn(nav, shape);
  const { state } = nav;
  const front = keysInFront(nav, state);
  const shown = useRef({ state, front });
  // As the next page is drawn, before the one left goes: where each was scrolled to.
  if (shown.current.state !== state || shown.current.front.join() !== front.join()) {
    const was = shown.current;
    // On two columns a page over the place (Prices & quotes) stands beside its list, which is still scrolled by hand.
    const listStays = document.documentElement.hasAttribute('data-bw-two-pane') && !!topOf(was.state).over;
    for (const el of document.querySelectorAll<HTMLElement>('[data-left-scroll]')) {
      const layer = layerIn(topOf(was.state), layerOf(el.dataset.leftScroll!));
      if (layer && (was.front.includes(layer.key) || (listStays && layer === topOf(was.state).hub && el.getClientRects().length))) put(layer.key, SCROLL + el.dataset.leftScroll, { value: { at: el.scrollTop, tall: el.scrollHeight } satisfies LeftScroll });
    }
    shown.current = { state, front };
  }
  useEffect(() => {
    // Closed for good: nothing goes back there.
    const open = new Set(state.stack.flatMap((p) => layers(p).map((l) => l?.key)));
    for (const key of left.keys()) if (!open.has(key)) left.delete(key);
  }, [state]);
  const keys = front.join();
  useEffect(() => {
    const wanted = new Map<string, LeftScroll & { since?: number; el?: HTMLElement; seen?: number; changed?: number }>();
    // Also of a page that stayed in front: beside a gig on two columns, what it had open there left the screen.
    for (const key of keys.split(',').filter(Boolean).map(Number))
      left.get(key)?.forEach(({ value }, name) => {
        if (name.startsWith(SCROLL) && (value as LeftScroll).at > 0) wanted.set(name.slice(SCROLL.length), { ...(value as LeftScroll) });
      });
    if (!wanted.size) return;
    let frame = 0;
    const began = Date.now();
    const look = () => {
      const now = Date.now();
      const late = now - began > DRAWN_MS;
      for (const el of document.querySelectorAll<HTMLElement>('[data-left-scroll]')) {
        const want = wanted.get(el.dataset.leftScroll!);
        if (!want || (!late && el.scrollHeight - el.clientHeight < want.at - 1)) continue;
        if (want.el !== el || want.seen !== el.scrollHeight) Object.assign(want, { el, seen: el.scrollHeight, changed: now });
        const short = el.scrollHeight < want.tall - 1;
        // Shorter than it was, it is held a moment after each change, and no longer: what scrolls it then is left to.
        if ((!short || now - want.changed! <= HOLD_MS) && Math.abs(el.scrollTop - want.at) > 1) el.scrollTop = want.at;
        // Still shorter than it was: what is read last (their gigs, over the rest) would push the place away.
        if (short) continue;
        want.since ??= now;
        if (now - want.since > HOLD_MS) wanted.delete(el.dataset.leftScroll!);
      }
      frame = wanted.size && !late ? requestAnimationFrame(look) : 0;
    };
    look();
    // Touched meanwhile, or something asked for from a notification: it is the person's again.
    const stop = () => cancelAnimationFrame(frame);
    TOUCHED.forEach((k) => window.addEventListener(k, stop, { capture: true, passive: true }));
    return () => {
      stop();
      TOUCHED.forEach((k) => window.removeEventListener(k, stop, true));
    };
  }, [keys]);
}
