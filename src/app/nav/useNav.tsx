/**
 * The React side of the navigation model (./navModel.ts): one store, owned by
 * AuthenticatedApp, shared through context.
 *
 *   const nav = useNav();
 *   nav.go('Events');                        // a menu item: fresh section, asks about unsaved edits first
 *   nav.openHub('members');                  // a page in the list column; Back returns here
 *   nav.openDetail('event', gig);            // the detail column (replaces the detail open)
 *   nav.openDetail('chat', chat, 'detail');  // from inside the open detail: Back returns to it
 *   nav.close('event');                      // back to where it was opened from
 *   nav.back();                              // one step (Android Back, Escape, "← Section")
 *   nav.lit                                  // the menu item to light
 *   nav.backName                             // what "← …" names
 *
 * Screens with their own local layers (a help sheet, the song viewer, a
 * search) close them when the section changes with `useCloseOnNavigate`.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type MutableRefObject } from 'react';
import type { TabName } from '@/app/types';
import { runGuarded } from '@/lib/unsavedGuard';
import { backDepth } from '@/lib/backStack';
import {
  backOf,
  backPlace,
  initialNav,
  isHubId,
  layerIn,
  litSection,
  navReducer,
  placeName,
  topOf,
  type DetailId,
  type HubId,
  type LayerId,
  type NavAction,
  type NavState,
  type CarriedPage,
  type Place,
  type Section,
  placeKey,
} from './navModel';

export interface Nav {
  state: NavState;
  top: Place;
  lit: Section;
  /** The menu item: everything else closes. Unsaved edits are asked about first (unless `force`). */
  go: (section: Section | TabName, opts?: { force?: boolean }) => void;
  /** A tab in front of the place on screen (a notification): Back returns there. */
  openTab: (tab: TabName, opts?: { again?: boolean; carries?: CarriedPage }) => void;
  /** `over`: in front of the place on screen, which stays mounted beneath (a plan over a quote). */
  openHub: (id: HubId, arg?: unknown, opts?: { over?: boolean; again?: boolean; step?: boolean }) => void;
  openDetail: (id: DetailId, arg?: unknown, from?: 'list' | 'detail', opts?: { again?: boolean; own?: boolean }) => void;
  close: (id: LayerId) => void;
  /** The page in the list column shown as another from now on (navModel, swapHub). */
  swapHub: (from: HubId, to: { id: HubId; arg?: unknown }, opts?: { over?: boolean }) => void;
  /** One step back; false when there is nowhere to go. */
  back: () => boolean;
  update: (id: LayerId, arg: unknown | ((prev: unknown) => unknown)) => void;
  /** A place left earlier (`now()` taken then), on screen again. */
  restore: (to: NavState) => void;
  /** What Back returns to, for "← {name}"; null at the start. */
  backName: ReturnType<typeof placeName> | null;
  /** The latest state, for handlers that run after a render (timers, listeners). */
  now: () => NavState;
  /** The back-handler depth of the page in front (see handleBackFromStack's floor). */
  backFloor: (key?: number) => number;
  /** Runs `open` for a notification: the gig, chat or notice it opens never takes the place of the one on screen, so Back returns to it. */
  inFront: (open: () => void, opts?: { again?: boolean; own?: boolean }) => void;
  /** How many times a menu item opened a fresh section: what waited for a Back before it is gone. */
  goes: { current: number };
  isInFront: () => false | 'front' | 'again' | 'own';
  /** Two columns on screen: a hub beside its detail is in front already. AuthenticatedApp keeps it. */
  twoPane: MutableRefObject<boolean>;
}

const NavContext = createContext<Nav | null>(null);

type Listener = (section: Section) => void;
const navigateListeners = new Set<Listener>();

/** Tells local layers that the section changed (see useCloseOnNavigate). */
export function emitNavigate(section: Section): void {
  navigateListeners.forEach((l) => l(section));
}

/**
 * While `open`, a menu item (a fresh section) calls `close`: a help sheet or a
 * search that is not part of the model must not stay over the new section.
 */
export function useCloseOnNavigate(open: boolean, close: () => void): void {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!open) return;
    const l: Listener = () => ref.current();
    navigateListeners.add(l);
    return () => {
      navigateListeners.delete(l);
    };
  }, [open]);
}

/**
 * A "Tell Sam" sheet holds a message kept nowhere else, so a notification does not close it: it goes aside
 * (`waits`: draw nothing) at the tap, whatever opens, and comes back (`back`) once the user leaves what opened
 * and is where the sheet was, or in another section. `count`: the messages waiting; a new one shows at once.
 * `front`: something the notification opened outside the model (the new gig form, a poll, Band files).
 */
export function useWaitsBehind(nav: Nav | null, count: number, front = false): { waits: boolean; back: boolean } {
  const [aside, setAside] = useState<{ place: string; waits: boolean; tap: number } | null>(null);
  const places = nav ? nav.state.stack.map(placeKey) : [];
  const path = places.join(' ');
  const last = useRef({ path, seq: 0, front, count, tap: 0, goes: 0 });
  useCloseOnNavigate(count > 0, () => {
    if (!nav) return;
    const place = placeKey(topOf(nav.now()));
    // Aside already (a second notification): it still goes back to where it was.
    setAside((a) => ({ place: a?.waits ? a.place : place, waits: true, tap: (a?.tap ?? 0) + 1 }));
  });
  const seq = nav?.state.seq ?? 0;
  useEffect(() => {
    const was = last.current;
    const goes = nav?.goes.current ?? 0;
    last.current = { path, seq, front, count, tap: aside?.tap ?? 0, goes };
    if (!aside) return;
    // Nothing left to say, or a new message: this one is about what the user did just now.
    if (count === 0 || count > was.count) { setAside(null); return; }
    const here = places[places.length - 1];
    // A menu item: the user left, and the sheet is there.
    if (goes !== was.goes) { setAside({ ...aside, place: here, waits: false }); return; }
    const opened = seq > was.seq && path !== was.path;
    if (!aside.waits) {
      // Back already, and a page still comes (Try again on a gig that did not load): in front too.
      if (opened || (front && !was.front)) setAside({ ...aside, place: was.path.split(' ').pop() ?? here, waits: true });
      return;
    }
    if (front) return;
    if (!places.includes(aside.place)) {
      // It opened in place of the page the sheet was on: left like any other.
      setAside(opened ? { ...aside, place: here } : { ...aside, waits: false });
    } else if (aside.tap === was.tap && here === aside.place && !opened && (path !== was.path || was.front)) setAside({ ...aside, waits: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `places` is `path`
  }, [path, seq, front, count, aside]);
  return { waits: !!aside?.waits && count > 0, back: !!aside && !aside.waits };
}

/** The place on screen (placeKey), for what stands outside the model (useLeavesWithList). */
let onScreen = '';
export const placeOnScreen = (): string => onScreen;

/** The store. AuthenticatedApp creates it once and provides it with <NavProvider>. */
export function useNavStore(initialTab: TabName = 'Home'): Nav {
  const [state, rawDispatch] = useReducer(navReducer, initialTab, initialNav);
  // Handlers read the state as of their own dispatches, not the last render.
  const latest = useRef(state);
  latest.current = state;
  // The back-handler depth when each layer opened: Back asks only the
  // handlers registered since (the page in front, not one hidden beneath).
  const floors = useRef(new Map<number, number>());
  const dispatch = useCallback((a: NavAction) => {
    const before = latest.current;
    latest.current = navReducer(before, a);
    onScreen = placeKey(topOf(latest.current));
    if (latest.current.seq !== before.seq) floors.current.set(latest.current.seq, backDepth());
    rawDispatch(a);
  }, []);
  // `key`: of that page alone, whatever opened on it since.
  const backFloor = useCallback((key?: number) => {
    if (key != null) return floors.current.get(key) ?? 0;
    const top = topOf(latest.current);
    const keys = [top.over?.key, top.hub?.key, top.detail?.key, top.aside?.key].filter((k): k is number => typeof k === 'number');
    if (!keys.length) return 0;
    return floors.current.get(Math.max(...keys)) ?? 0;
  }, []);

  const goes = useRef(0);
  const go = useCallback(
    (section: Section | TabName, opts?: { force?: boolean }) => {
      const run = () => {
        goes.current += 1;
        dispatch({ type: 'go', section });
        emitNavigate(section === 'More' ? 'Settings' : section);
      };
      if (opts?.force) run();
      else runGuarded(run);
    },
    [dispatch],
  );
  const openTab = useCallback(
    (tab: TabName, opts?: { again?: boolean; carries?: CarriedPage }) => dispatch({ type: 'openTab', tab, again: opts?.again, carries: opts?.carries }),
    [dispatch],
  );
  const openHub = useCallback(
    (id: HubId, arg?: unknown, opts?: { over?: boolean; again?: boolean; step?: boolean }) => dispatch({ type: 'openHub', id, arg, over: opts?.over, again: opts?.again, step: opts?.step }),
    [dispatch],
  );
  const openDetail = useCallback(
    (id: DetailId, arg?: unknown, from?: 'list' | 'detail', opts?: { again?: boolean; own?: boolean }) =>
      dispatch({ type: 'openDetail', id, arg, from, again: opts?.again, own: opts?.own }),
    [dispatch],
  );
  const close = useCallback((id: LayerId) => dispatch({ type: 'close', id }), [dispatch]);
  const swapHub = useCallback((from: HubId, to: { id: HubId; arg?: unknown }, opts?: { over?: boolean }) => dispatch({ type: 'swapHub', from, to, over: opts?.over }), [dispatch]);
  const back = useCallback(() => {
    if (!backOf(latest.current)) return false;
    dispatch({ type: 'back' });
    return true;
  }, [dispatch]);
  const update = useCallback(
    (id: LayerId, arg: unknown | ((prev: unknown) => unknown)) => dispatch({ type: 'update', id, arg }),
    [dispatch],
  );
  const restore = useCallback((to: NavState) => dispatch({ type: 'restore', to }), [dispatch]);
  const now = useCallback(() => latest.current, []);
  const twoPane = useRef(false);
  const front = useRef<false | 'front' | 'again' | 'own'>(false);
  const inFront = useCallback((open: () => void, opts?: { again?: boolean; own?: boolean }) => {
    front.current = opts?.own ? 'own' : opts?.again ? 'again' : 'front';
    try {
      open();
    } finally {
      front.current = false;
    }
  }, []);
  const isInFront = useCallback(() => front.current, []);

  return useMemo(() => {
    const prev = backPlace(state);
    return {
      state,
      top: topOf(state),
      lit: litSection(state),
      go,
      openTab,
      openHub,
      openDetail,
      close,
      swapHub,
      back,
      update,
      restore,
      twoPane,
      inFront,
      isInFront,
      goes,
      backName: prev ? placeName(prev) : null,
      now,
      backFloor,
    };
  }, [state, go, openTab, openHub, openDetail, close, swapHub, back, update, restore, now, backFloor, inFront, isInFront]);
}

export const NavProvider: React.FC<{ value: Nav; children: React.ReactNode }> = ({ value, children }) => (
  <NavContext.Provider value={value}>{children}</NavContext.Provider>
);

/** The app's navigation. Outside the signed-in app (tests, onboarding): null. */
export function useNavOptional(): Nav | null {
  return useContext(NavContext);
}

export function useNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useNav outside <NavProvider>');
  return nav;
}

/** On the open Duo a gig's chat takes both columns, the thread and the gig's times (on a tablet it keeps the list beside it). */
const chatOverBoth = () => {
  const root = document.documentElement;
  return root.hasAttribute('data-bw-chat-context') && !root.hasAttribute('data-bw-wide');
};

/** The open hub `id` is beneath something: a page over it, or the detail (beside it on two columns, unless that keeps another aside or is a chat over both). */
export function hubCovered(nav: Pick<Nav, 'twoPane'>, top: Place, id: LayerId): boolean {
  if (top.over) return top.over.id !== id;
  return top.hub?.id === id && !!top.detail
    && (!nav.twoPane.current || !!top.aside || (top.detail.id === 'chat' && chatOverBoth()));
}

/** What was deleted leaves: also the copy beneath a page it was opened in front of. */
export function closeEveryCopy(nav: Pick<Nav, 'now' | 'close'>, id: LayerId, is: (arg: unknown) => boolean) {
  for (let l = layerIn(topOf(nav.now()), id); l && is(l.arg); l = layerIn(topOf(nav.now()), id)) nav.close(id);
}

type SetState<T> = (v: T | ((prev: T) => T)) => void;

/**
 * A layer as an open flag, for code written with `useState(false)`: true
 * opens it in front (Back returns), false closes it (back to where it came from).
 */
export function useLayerFlag(nav: Nav, id: LayerId): [boolean, SetState<boolean>] {
  const open = !!layerIn(nav.top, id);
  const set = useCallback<SetState<boolean>>(
    (v) => {
      const top = topOf(nav.now());
      const cur = !!layerIn(top, id);
      const next = typeof v === 'function' ? (v as (p: boolean) => boolean)(cur) : v;
      // Asked for while it waits beneath a gig or a chat: it comes to the front (12-21).
      const again = cur && next && isHubId(id) && hubCovered(nav, top, id);
      if (next === cur && !again) return;
      if (!next) nav.close(id);
      else if (isHubId(id)) nav.openHub(id, undefined, { again });
      else nav.openDetail(id, true, top.detail ? 'detail' : 'list');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nav's functions are stable
    [id],
  );
  return [open, set];
}

/**
 * A layer that carries a value (the open gig, the open chat, the Home card),
 * for code written with `useState<T | null>(null)`. A new value opens it
 * (`same` tells a new thing from new data of the open one); null closes it;
 * an updater function only updates the open one.
 */
export function useLayerValue<T>(
  nav: Nav,
  id: LayerId,
  opts: { same?: (a: T, b: T) => boolean; from?: (cur: Place) => 'list' | 'detail' } = {},
): [T | null, SetState<T | null>] {
  const layer = layerIn(nav.top, id);
  const value = (layer?.arg ?? null) as T | null;
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const set = useCallback<SetState<T | null>>(
    (v) => {
      const top = topOf(nav.now());
      const cur = (layerIn(top, id)?.arg ?? null) as T | null;
      if (typeof v === 'function') {
        if (cur === null) return;
        const next = (v as (p: T | null) => T | null)(cur);
        if (next === null) nav.close(id);
        else if (next !== cur) nav.update(id, next);
        return;
      }
      if (v === null) {
        if (cur !== null) nav.close(id);
        return;
      }
      if (nav.isInFront() === 'own' && !isHubId(id)) {
        nav.openDetail(id, v, 'list', { own: true });
        return;
      }
      if (nav.isInFront() && !isHubId(id)) {
        const shown = top.detail?.id === id ? (top.detail.arg as T) : null;
        const same = shown !== null && (v === shown || !!optsRef.current.same?.(shown, v));
        // A page over it (its residency, the prices): in front of that page, which Back returns to.
        if (same && top.over) nav.openDetail(id, v, 'detail');
        // The gig Home shows by itself, asked for: the user's own now, a step over Home. One copy, so closing it once closes it.
        else if (same && top.detail?.own) nav.openDetail(id, v, 'list');
        else if (same && nav.isInFront() === 'again') nav.openDetail(id, v, 'detail', { again: true });
        else if (same) nav.update(id, v);
        else nav.openDetail(id, v, 'detail');
        return;
      }
      const same = cur !== null && (v === cur || !!optsRef.current.same?.(cur, v));
      if (same && !(isHubId(id) && hubCovered(nav, top, id))) {
        // Kept aside (the gig a chat was opened from): asking for it again
        // goes back to it, on one pane too (12-20 case 6, review H3).
        if (top.aside?.id === id && top.detail && top.detail.id !== id) nav.close(top.detail.id);
        if (v !== cur) nav.update(id, v);
        return;
      }
      // Over the gig or chat on screen, also when this hub waits beneath it (12-21).
      if (isHubId(id)) nav.openHub(id, v, { again: true, step: nav.isInFront() === 'again' });
      else nav.openDetail(id, v, optsRef.current.from?.(top));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nav's functions are stable
    [id],
  );
  return [value, set];
}
