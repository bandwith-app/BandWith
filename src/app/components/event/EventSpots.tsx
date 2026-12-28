import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { clearSpot, lightSpot, useSpotAsk, useSpotLoaded, usesKeys, type SpotAsk, type SpotKind, type SpotLoaded } from '@/lib/spotlight';

/** The spots of a gig's or rehearsal's page (src/lib/spotlight.ts). */
const KINDS = ['answer', 'todo', 'lineup', 'sub', 'details', 'notes', 'sessionNotes', 'rider', 'stage', 'readiness', 'setlist', 'fee', 'payout'] as const satisfies readonly SpotKind[];

/** The lineup card on the page shows this many people; its sheet shows them all. */
export const LINEUP_ON_PAGE = 6;

/** In a lineup ask's parts: straight to "Find a sub" for that person (Home's day). */
export const FIND_SUB = 'find-sub';

export interface EventSpotState {
  me?: string | null;
  isAdmin: boolean;
  /** The gig workspace has tabs (tablet, computer). */
  tabs: boolean;
  members: { userId?: string; status: string }[] | null;
  /** "Find a sub" and the subs asked are in the lineup sheet. */
  canFindSub: boolean;
  /** The subs asked are listed in the lineup sheet; as canFindSub, unless told (a possible gig: asked before, no new one). */
  subsListed?: boolean;
  /** The reader's own payout was sent and waits for their "Received", in Fee & payouts. */
  confirmPayout: boolean;
  /** The lineup is one line on the page (a rehearsal, the day of the gig): names only for who is missing. */
  lineupInLine?: boolean;
  /** The lineup is one row that says how many (who plays the gig): the names are in its sheet. */
  lineupInRow?: boolean;
}

/** What to open before the spot can be seen. */
export interface EventSpotPlace {
  tab?: 'overview' | 'setlist' | 'rider' | 'money';
  sheet?: 'fee' | 'lineup';
  /** Phones: the Rider & stage page. */
  rider?: boolean;
  /** "Find a sub" for this person, over the page. */
  findSub?: string;
}

/** null: not known yet, the lineup is still loading. */
export function eventSpotPlace(ask: Pick<SpotAsk, 'kind' | 'id' | 'parts'>, s: EventSpotState): EventSpotPlace | null {
  const overview: EventSpotPlace = s.tabs ? { tab: 'overview' } : {};
  const payouts: EventSpotPlace = s.tabs && s.isAdmin ? { tab: 'money' } : { sheet: 'fee' };
  switch (ask.kind) {
    case 'setlist':
      return s.tabs ? { tab: 'setlist' } : {};
    case 'rider':
      return s.tabs ? { tab: 'rider' } : { rider: true };
    case 'fee':
      return s.members ? (s.confirmPayout ? payouts : overview) : null;
    case 'payout':
      return payouts;
    case 'sub':
      return (s.subsListed ?? s.canFindSub) ? { ...overview, sheet: 'lineup' } : overview;
    case 'lineup': {
      if (!ask.id) return overview;
      if (!s.members) return null;
      const at = s.members.findIndex((m) => m.userId === ask.id);
      if (ask.parts?.includes(FIND_SUB) && s.canFindSub && s.members[at]?.status === 'declined') return { ...overview, findSub: ask.id };
      if (s.lineupInRow) return { ...overview, sheet: 'lineup' };
      if (s.lineupInLine) {
        const row = s.members.filter((m) => m.status !== 'confirmed').findIndex((m) => m.userId === ask.id);
        if (row < 0 || row >= LINEUP_ON_PAGE) return { ...overview, sheet: 'lineup' };
      }
      // Not in the card on the page, or their row there has no "Find a sub".
      return at >= LINEUP_ON_PAGE || (s.canFindSub && s.members[at]?.status === 'declined') ? { ...overview, sheet: 'lineup' } : overview;
    }
    default:
      return overview;
  }
}

const samePlace = (a: EventSpotPlace, b: EventSpotPlace) => a.tab === b.tab && a.sheet === b.sheet && !!a.rider === !!b.rider;

const popupUp = () => !!document.querySelector('[data-bw-urgent],[data-whats-new]');
/** No pop-up is over the page since this ask: nothing opens behind one. */
function useNoPopup(at: number) {
  const [clear, setClear] = useState(0);
  useEffect(() => {
    if (!at) return;
    if (!popupUp()) return setClear(at);
    const look = window.setInterval(() => {
      if (popupUp()) return;
      window.clearInterval(look);
      setClear(at);
    }, 100);
    return () => window.clearInterval(look);
  }, [at]);
  return !!at && clear === at;
}

const ownFrame = (e: SyntheticEvent<HTMLElement>) => e.currentTarget.removeAttribute('data-spot-quiet');
/**
 * For a button with a list of spots in it. The light on one of them (drawn right after) puts the focus on
 * the button: the light alone is the frame then, until a key is used.
 */
export const oneFrame = {
  onFocus: ({ currentTarget: list }: SyntheticEvent<HTMLElement>) =>
    queueMicrotask(() => list.toggleAttribute('data-spot-quiet', !usesKeys() && !!list.querySelector('[data-spotlight]'))),
  onKeyDown: ownFrame,
  onKeyUp: ownFrame,
  onBlur: ownFrame,
};

/** What comes up by itself over the page (as spotlight.ts): closing it is not touching the page. */
const POPUPS = '[data-bw-urgent],[data-bw-urgent-backdrop],[data-whats-new]';
/** Longest wait for the rest of the page before what is already there may be lit. */
const SETTLE_MS = 4000;
/** Written on the event itself, from the app's list: that may not have heard of the change yet. */
const ON_EVENT: readonly SpotKind[] = ['answer', 'details', 'notes', 'stage'];

/**
 * Whether the page may be looked through for the spot: what loads on it is there (a
 * section lit while it says "Loading" would be dark again when its content comes), and
 * on a page that was already open, what the notification is about was read again.
 */
export function useEventSpotsReady(eventId: string | null | undefined, settled: boolean, read: (ask: SpotAsk) => unknown): { ready: boolean; read: boolean; failed: boolean } {
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    const timer = window.setTimeout(() => setLate(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [eventId]);

  const ask = useSpotAsk(KINDS, eventId);
  const at = ask?.at ?? 0;
  const [fresh, setFresh] = useState(0);
  /** The ask whose read landed: only then what isn't there is gone. */
  const [landed, setLanded] = useState(0);
  /** The ask whose read failed. */
  const [failed, setFailed] = useState(0);
  /** The event whose page was all there once: it is an open page from then on, also while something on it is read again. */
  const opened = useRef<string | null>(null);
  if (settled && eventId) opened.current = eventId;
  const now = useRef({ ask, open: false, read });
  now.current = { ask, open: !!eventId && opened.current === eventId, read };
  useEffect(() => {
    const { ask: asked, open, read: again } = now.current;
    if (!at || !asked) return;
    let live = true;
    const done = () => {
      if (live) setFresh(at);
    };
    // Just opened: it is being read now. No signal: what is here is all there is.
    if ((!open && !ON_EVENT.includes(asked.kind)) || navigator.onLine === false) {
      setLanded(at);
      return done();
    }
    // Slow: what is here may be lit meanwhile.
    const timer = window.setTimeout(done, SETTLE_MS);
    const end = (ok: unknown) => {
      if (live) (ok === false ? setFailed : setLanded)(at);
      done();
    };
    Promise.resolve(again(asked)).then(end, () => end(false));
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [at]);
  return { ready: (settled || late) && (!at || fresh === at), read: landed === at, failed: !!at && failed === at };
}

/**
 * A notification about one thing on this event: opens the tab or the sheet it is in.
 * Finding and lighting it is spotlight.ts. A component of its own, since EventDetail
 * returns early above, where no hook may follow.
 */
export function EventSpots({ eventId, ready, read, failed, state, loaded, shown, onGo }: {
  eventId?: string | null;
  /** useEventSpotsReady: nothing is opened, or called gone, before. */
  ready: boolean;
  /** useEventSpotsReady: what was asked for was read, so what isn't there is gone. */
  read: boolean;
  /** useEventSpotsReady: it could not be read. What is here is all there is. */
  failed: boolean;
  state: EventSpotState;
  /** Read from the server: what is asked for and isn't there is gone. 'failed': it could not be read. */
  loaded: { answer: boolean; lineup: SpotLoaded; subs: SpotLoaded; todos: SpotLoaded; rider: SpotLoaded; readiness: SpotLoaded };
  /** What is open now. */
  shown: { tab: string | null; sheet: string | null; rider: boolean };
  onGo: (place: EventSpotPlace) => void;
}): null {
  const ask = useSpotAsk(KINDS, eventId);
  const sure = ready && read;
  /** What this page says of a list: nothing before its own read ended. */
  const says = (list: SpotLoaded): SpotLoaded => (sure ? list : ready && failed && 'failed');
  useSpotLoaded('lineup', says(loaded.lineup), eventId);
  useSpotLoaded('payout', says(loaded.lineup), eventId);
  useSpotLoaded('fee', says(loaded.lineup), eventId);
  // Their rows are only where a sub can still be asked.
  useSpotLoaded('sub', (state.subsListed ?? state.canFindSub) && says(loaded.subs), eventId);
  useSpotLoaded('todo', says(loaded.todos), eventId);
  // Never gone: a night I said yes to, a gig that is over or cancelled has nothing to answer (its date is lit).
  useSpotLoaded('answer', false, eventId);
  useSpotLoaded('details', says(true), eventId);
  useSpotLoaded('notes', says(true), eventId);
  useSpotLoaded('sessionNotes', says(true), eventId);
  useSpotLoaded('rider', says(loaded.rider), eventId);
  useSpotLoaded('stage', says(true), eventId);
  useSpotLoaded('setlist', says(true), eventId);
  useSpotLoaded('readiness', says(loaded.readiness), eventId);

  const go = useRef(onGo);
  go.current = onGo;
  /** Opened once for each tap: a sheet the reader closes stays closed. */
  const opened = useRef<{ at: number; place: EventSpotPlace; seen: boolean; sure: boolean } | null>(null);
  const place = ask && ready ? eventSpotPlace(ask, state) : null;
  const at = ask?.at ?? 0;
  const clear = useNoPopup(at);
  const known = !!place && clear;
  /** The ask during which the reader tapped, scrolled or typed. */
  const touched = useRef(0);
  useEffect(() => {
    if (!at) return;
    const touch = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest(POPUPS))) touched.current = at;
    };
    const on = ['pointerdown', 'wheel', 'keydown', 'touchmove'];
    on.forEach((e) => window.addEventListener(e, touch, { capture: true, passive: true }));
    return () => on.forEach((e) => window.removeEventListener(e, touch, true));
  }, [at]);
  useEffect(() => {
    if (!at || !known || !place) return;
    const before = opened.current?.at === at ? opened.current : null;
    // Chosen from what was here while the read took long: once more when it lands, if it says another place.
    if (before && (before.sure || !read)) return;
    if (before && samePlace(before.place, place)) {
      before.sure = true;
      return;
    }
    opened.current = { at, place, seen: false, sure: read };
    // The reader is at something else since the tap: nothing is opened, or closed, under them.
    const here = (shown.sheet ?? null) === (place.sheet ?? null) && (!place.tab || shown.tab === place.tab) && shown.rider === !!place.rider;
    if (touched.current === at) {
      if (!here) clearSpot();
      return;
    }
    go.current(place);
    // Its own sheet is what was asked for: nothing to light under it.
    if (place.findSub) clearSpot();
    // The place is new on every render: the tap and whether it is known decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, known, read]);
  // Closed, or another tab picked, before anything was lit: the reader moved on.
  useEffect(() => {
    const o = opened.current;
    if (!at || !o || o.at !== at) return;
    const there = (!o.place.sheet || shown.sheet === o.place.sheet) && (!o.place.tab || !shown.tab || shown.tab === o.place.tab) && (!o.place.rider || shown.rider);
    if (there) o.seen = true;
    else if (o.seen) clearSpot();
  }, [at, known, shown.sheet, shown.tab, shown.rider]);

  /** Found here, not by its kind and id: the rider's page is outside this one, a fee notice may be about
   *  the reader's payout, a sub's row isn't shown for a rehearsal or a gig that is over, and an old
   *  invitation may have nothing left to answer. */
  const direct = !ask || !ready
    ? null
    : ask.kind === 'rider'
      ? '[data-spot="rider"]'
      : ask.kind === 'fee' && state.confirmPayout && state.me
        ? `[data-spot="payout"][data-spot-id="${state.me}"]`
        : ask.kind === 'sub' && !(state.subsListed ?? state.canFindSub)
          ? `[data-spot-scope="${eventId}"] [data-spot="lineup"]:not([data-spot-id])`
          : ask.kind === 'answer' && (sure || (ready && failed)) && loaded.answer
            ? `[data-spot-scope="${eventId}"] [data-spot="details"][data-spot-part="date"]`
            : null;
  const toAnswer = ask?.kind === 'answer';
  useEffect(() => {
    if (!at || !direct) return;
    let top: number | null = null;
    const look = window.setInterval(() => {
      // A pop-up is over the page: not before it is closed (as spotlight.ts).
      if (popupUp()) return;
      // Something to answer after all: that is what is lit. (Not in the selector: older phones have no :has.)
      if (toAnswer && document.querySelector(`[data-spot-scope="${eventId}"] [data-spot="answer"]`)) return;
      const el = [...document.querySelectorAll<HTMLElement>(direct)].find((e) => typeof e.checkVisibility !== 'function' || e.checkVisibility());
      if (!el) return;
      // Once its page or sheet has slid in.
      const now = Math.round(el.getBoundingClientRect().top);
      if (now === top) lightSpot(el);
      top = now;
    }, 100);
    return () => window.clearInterval(look);
  }, [at, direct, toAnswer, eventId]);
  return null;
}
