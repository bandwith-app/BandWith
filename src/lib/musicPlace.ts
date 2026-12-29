import { useEffect, useRef, useSyncExternalStore } from 'react';
import { dismissAppToast, showAppToast } from './appToast';
import { onPlayerChange, playerClock, playerState, playTrack, type PlayerTrack } from './audioPlayer';
import { onDeletesChange, pendingDeletes } from './deferredDelete';
import { onDeviceAccountLeaves } from './deviceAccount';
import { t } from './i18n';
import { onFilesTakenOff } from './takenOffFiles';
import { stopOutsideSound } from './outsideSound';
import { closeLyrics, currentLyricsDoc, onLyricsChange, openLyrics, type LyricsDoc } from './lyrics';
import { endPractice, onPracticeChange, practiceSession, returnToPractice, type PracticeSession } from './practiceSession';
import { spotAsked } from './spotlight';

/**
 * Where the music plays (owner, 12-22). A song belongs to the page it was started from: a song's page,
 * a setlist, the Repertoire's list, a suggestion, To practice, or the lyrics opened from Home. Left for
 * any other page, however that one was opened, the music stops, and a notice offers Resume: the same
 * page, song and point. It never plays on under another section.
 *
 * Not leaving: the lyrics closed over that page, a sheet over it, the setlist's next song, another app
 * in front, the phone locked, a notification about the same song or setlist. On two columns the page
 * may leave while the list it is in stays on screen: the music goes on, its player over that list.
 *
 * Each page that can play says it is on screen (useMusicPage), whatever covers all of them says so
 * (useMusicCovered), and AuthenticatedApp lends its navigation (useMusicHost).
 */

/** 'songs' | 'song:<id>' | 'setlist:<id>' | 'suggestion:<id>' | 'practise' | 'reader:<song id>' */
type Page = { place: string; hub?: string; again?: () => void; /** Its own content is still loading. */ loading?: boolean };
interface Owner extends Page {
  /** Played with the lyrics, to practice. */
  practice: boolean;
}
interface Host {
  /** The place on screen: changes with every move. */
  key: string;
  /** The key of a place taken from `onScreen`. */
  keyOf: (saved: unknown) => string;
  bandId: string | null;
  /** The navigation as drawn. Never the one just asked for: on a slow phone a page may be decided on and not drawn yet. */
  onScreen: unknown;
  /** Asks about unsaved changes, closes what is in front, goes back to `saved`, then runs `then`. */
  restore: (saved: unknown, then: () => void) => void;
}
interface Offer {
  owner: Owner;
  nav: unknown;
  track: PlayerTrack;
  ref: string;
  at: number;
  session: PracticeSession | null;
  doc: LyricsDoc | null;
  toast: string;
}

const pages = new Map<symbol, Page>();
const lists = new Map<symbol, string>();
/** What is in front of the pages: true when it takes every column, the list beside them too. */
const covers = new Map<symbol, boolean>();
let host: { current: Host } | null = null;
let owner: Owner | null = null;
/** The page that says it starts the next song itself (a row's own Play, beside a song's page). */
let startsFrom: Page | null = null;
/** The navigation as it was with the owner on screen. */
let seen: unknown = null;
let offer: Offer | null = null;
/** Resumed: its page is on its way (`key`: the place it comes back to; `there`: that place is on screen). */
let coming: { until: number; key: string; there: boolean } | null = null;
/** Resumed with its lyrics: they open once its page is there, so they are over it and Back closes them first. */
let withLyrics: { place: string; doc: LyricsDoc; until: number } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** A notification about it was tapped: how long its page may still take. */
let asked: { ask: unknown; until: number } | null = null;

/** How long a page may take to come back after Resume, or to open from a notification. */
const COMING_MS = 5000;
const LOOK_MS = 150;
/** A notification's page may go and come back once as it opens. */
const ARRIVED_MS = 1000;
/** The way out closes the lyrics a moment before the page: they were open. */
const JUST_CLOSED_MS = 600;
/** The same, when the page that opens is still loading (a gig from a notification). */
const LEAVING_MS = 15_000;

const listeners = new Set<() => void>();
const backListeners = new Set<(place: string) => void>();
/** The page to open again, until it is taken: its view may not be there yet. */
let wanted: string | null = null;

let doc: LyricsDoc | null = null;
let closed: { doc: LyricsDoc; until: number } | null = null;
function read() {
  const next = currentLyricsDoc();
  // Closed again while closed (each page that opens closes them): still the ones closed before.
  if (next) closed = null;
  else if (doc) closed = { doc, until: Date.now() + JUST_CLOSED_MS };
  doc = next;
}

/** Another page is opening: the lyrics in front close for it, and come back with Resume. */
export function closeLyricsToLeave(): void {
  const open = currentLyricsDoc();
  closeLyrics();
  if (open) closed = { doc: open, until: Date.now() + LEAVING_MS };
}

/** Closed by the reader's own X or Back: they stay closed, also when the page is left right after. */
export function closeLyricsByHand(): void {
  closeLyrics();
  closed = null;
}

const setlistKey = (s: PracticeSession | null) => (s?.name && s.setlistId ? `setlist:${s.setlistId}` : null);
/** The session of the song in the player (or of a setlist on a song with no recording). */
const playing = (): PracticeSession | null => {
  const s = practiceSession();
  const track = playerState().track;
  if (!s) return null;
  if (!track) return s.name ? s : null;
  return s.songs[s.index]?.id === track.id ? s : null;
};
/** A setlist open on the song page plays only while the player has its song. */
const active = () => {
  const s = practiceSession();
  return !!playerState().track || (!!s?.name && !s.page);
};
const shown = (place: string) => !covers.size && [...pages.values()].some((p) => p.place === place);

/** On screen with its content: a song's page shows once the song is read. */
const drawn = (place: string) => !covers.size && [...pages.values()].some((p) => p.place === place && !p.loading);

function where(o: Owner | null): 'page' | 'list' | false {
  if (!o) return false;
  if (shown(o.place)) return 'page';
  return o.hub && ![...covers.values()].includes(true) && [...lists.values()].includes(o.hub) ? 'list' : false;
}

/** The page in front that a song just started belongs to; the lyrics only when no page is under them. */
function front(): Page | null {
  const all = [...pages.values()].reverse();
  return startsFrom ?? (all.find((p) => !p.place.startsWith('reader:')) || all[0] || null);
}

const take = (p: Page, practice: boolean): Owner => ({ place: p.place, hub: p.hub, again: p.again, practice });

/** A song started: whose is it? */
function started() {
  const s = playing();
  const page = front();
  startsFrom = null;
  // The setlist's next song: still the setlist's, also with its page beneath a gig.
  if (owner && setlistKey(s) === owner.place) return;
  if (!page) return;
  const now = currentLyricsDoc();
  owner = take(page, !!now?.practice && now.songId === playerState().track?.id);
  coming = null;
}

let last: PlayerTrack | null = null;
let resuming = false;
function heard() {
  const { track } = playerState();
  const isNew = track !== last && !!track;
  last = track;
  if (resuming) return;
  // Another song: going back to the one before is no longer what was asked.
  if (isNew) dropOffer();
  if (isNew || !active()) withLyrics = null;
  if (isNew || (!owner && active())) started();
  if (!active()) owner = null;
  look();
}

/** Looks once every page has said where it is: one goes and the next comes in the same moment. */
function look(ms = 0) {
  listeners.forEach((l) => l());
  if (timer) clearTimeout(timer);
  timer = setTimeout(settle, ms);
}

/**
 * The same song or setlist on another page that is on screen: the music is that page's now. A setlist
 * whose list is still there beside another page (`exact`) stays the setlist's, also beside its song's page.
 */
function moved(exact = false): boolean {
  const track = playerState().track;
  const setlist = setlistKey(playing());
  const same = exact && setlist ? [setlist] : [track && `song:${track.id}`, setlist];
  const page = covers.size ? undefined : [...pages.values()].find((p) => same.includes(p.place));
  if (page && owner) owner = take(page, owner.practice);
  return !!page;
}

/** A notification about it was tapped, and its page is still opening. */
function opening(): boolean {
  const ask = spotAsked();
  if (!ask?.id) return false;
  if (asked?.ask !== ask) asked = { ask, until: Date.now() + COMING_MS };
  if (Date.now() > asked.until) return false;
  // It is there: leaving it from now on is leaving.
  if (shown(`${ask.kind}:${ask.id}`)) asked.until = Math.min(asked.until, Date.now() + ARRIVED_MS);
  return (ask.kind === 'song' && ask.id === playerState().track?.id) || (ask.kind === 'setlist' && `setlist:${ask.id}` === setlistKey(playing()));
}

function settle() {
  timer = null;
  if (!host || !owner) return;
  if (!active()) {
    owner = null;
    return;
  }
  const at = where(owner);
  if (at === 'page' || moved(!!at) || at) {
    // Two columns, another page beside the list now: the lyrics it closed are not where Resume goes back to.
    if (at === 'list' && seen !== host.current.onScreen) closed = null;
    seen = host.current.onScreen;
    coming = null;
    if (withLyrics && (withLyrics.place !== owner.place || Date.now() > withLyrics.until)) withLyrics = null;
    else if (withLyrics && drawn(owner.place)) {
      const words = withLyrics.doc;
      withLyrics = null;
      if (words.songId === playerState().track?.id && !currentLyricsDoc()) openLyrics(words);
    }
    opening();
    listeners.forEach((l) => l());
    return;
  }
  if (coming?.key === host.current.key) coming.there = true;
  // It took too long, or the user went elsewhere meanwhile.
  else if (coming?.there) coming = null;
  if (coming && Date.now() > coming.until) coming = null;
  if (coming || opening()) return look(LOOK_MS);
  left();
}

/** Its page is no longer on screen. */
function left() {
  const p = playerState();
  const was = owner!;
  const session = playing();
  const wasPlaying = p.status === 'playing' || p.status === 'loading';
  const words = currentLyricsDoc() ?? withLyrics?.doc ?? (closed && Date.now() < closed.until ? closed.doc : null);
  withLyrics = null;
  const at = p.status === 'loading' ? p.position : (playerClock()?.position ?? p.position);
  const { track, ref } = p;
  owner = null;
  dropOffer();
  endPractice();
  if (!wasPlaying || !track || !ref || deleted(was.place, track.id)) return;
  // The lyrics of another song, or opened only to read, are not part of it.
  const mine: Offer = { owner: was, nav: seen, track, ref, at, session, doc: words?.songId === track.id ? words : null, toast: '' };
  offer = mine;
  mine.toast = showAppToast(was.practice || session ? t('Practice stopped') : t('Music stopped'), 'info', { label: t('Resume'), onClick: () => resume(mine) });
}

/** Deleted and still in its Undo: the server has it, the band doesn't. */
const deleted = (place: string, songId: string) => pendingDeletes().some((d) => d.key === place || d.key === `song:${songId}`);

function dropOffer() {
  if (offer) dismissAppToast(offer.toast);
  offer = null;
}

/** Resume: the page as it was, the music from where it stopped. Once, however many taps. */
function resume(o: Offer) {
  if (o !== offer || !host) return;
  offer = null;
  const { restore, keyOf } = host.current;
  restore(o.nav, () => {
    owner = o.owner;
    coming = { until: Date.now() + COMING_MS, key: keyOf(o.nav), there: false };
    resuming = true;
    try {
      if (o.owner.again) o.owner.again();
      else if (!o.owner.place.startsWith('reader:')) {
        wanted = o.owner.place;
        backListeners.forEach((l) => l(o.owner.place));
      }
      const words = o.doc && { ...o.doc, autoStart: false };
      if (words && o.owner.place.startsWith('reader:')) openLyrics(words);
      else withLyrics = words && { place: o.owner.place, doc: words, until: Date.now() + COMING_MS };
      const play = () => void playTrack(o.track, o.ref, o.at);
      if (o.session) returnToPractice(o.session, play);
      else play();
    } finally {
      resuming = false;
    }
    look(LOOK_MS);
  });
}

/** Live opens or counts a song in, another band, signed out: the music stops, with nothing to resume. */
export function stopMusicForGood(): void {
  dropOffer();
  owner = null;
  wanted = null;
  withLyrics = null;
  if (active()) endPractice();
  stopOutsideSound();
}
// Its file is no longer the song's: nothing left to resume.
onFilesTakenOff(({ songId, gone }) => {
  if (offer && offer.track.id === songId && gone.includes(offer.ref)) dropOffer();
});
onDeviceAccountLeaves(() => {
  dropOffer();
  withLyrics = null;
  owner = null;
  wanted = null;
});

/** The next song is started by this page, though another one is in front of it. */
export const playsFrom = (place: string, hub?: string): void => {
  startsFrom = { place, hub };
};

// ── The pages ────────────────────────────────────────────────────────────

/** This page is on screen (null: it isn't) and can play. `hub`: the list it is in; `again` opens it for Resume; `ready` false: still loading. */
export function useMusicPage(place: string | null, opts: { hub?: string; again?: () => void; ready?: boolean } = {}): void {
  const { hub } = opts;
  const loading = opts.ready === false;
  const has = !!opts.again;
  // `again` as it was while this place was on screen: once it leaves, it no longer knows which one it showed.
  const own = useRef<{ place: string | null; again?: () => void }>({ place: null });
  if (own.current.place !== place) own.current = { place };
  own.current.again = opts.again;
  useEffect(() => {
    if (!place) return;
    const me = Symbol(place);
    const mine = own.current;
    pages.set(me, { place, hub, loading, ...(has ? { again: () => mine.again?.() } : {}) });
    look();
    return () => {
      pages.delete(me);
      look();
    };
  }, [place, hub, has, loading]);
}

/** Two columns: this hub's list is on screen (null: it isn't), whatever is beside it. */
export function useMusicList(hub: string | null): void {
  useEffect(() => {
    if (!hub) return;
    const me = Symbol(hub);
    lists.set(me, hub);
    look();
    return () => {
      lists.delete(me);
      look();
    };
  }, [hub]);
}

/**
 * Whether the gig, rehearsal or quote form fills the window, the list beside it too: a new one on a tablet
 * (one screen), a new gig or quote on the Duo (its preview on the other half). One that edits opens beside the list.
 */
export function formTakesAll(form: { open: boolean; editing: boolean; type: string | null; wide: boolean }): boolean {
  return form.open && !form.editing && (form.wide || form.type !== 'rehearsal');
}

/** A form or a page outside the navigation is in front of every page that plays. `all`: of the list beside them too. */
export function useMusicCovered(on: boolean, all = false): void {
  useEffect(() => {
    if (!on) return;
    const me = Symbol('cover');
    covers.set(me, all);
    look();
    return () => {
      covers.delete(me);
      look();
    };
  }, [on, all]);
}

/** Resume asks for this place again: a page whose view keeps it open by itself. */
export function useMusicBack(open: (place: string) => void): void {
  const ref = useRef(open);
  ref.current = open;
  useEffect(() => {
    const l = (place: string) => {
      wanted = null;
      ref.current(place);
    };
    backListeners.add(l);
    if (wanted) l(wanted);
    return () => {
      backListeners.delete(l);
    };
  }, []);
}

/** AuthenticatedApp's side. */
export function useMusicHost(h: Host): void {
  const ref = useRef(h);
  // With the pages' own effects: what is on screen and where we are always agree.
  useEffect(() => {
    ref.current = h;
  });
  useEffect(() => {
    host = ref;
    last = playerState().track;
    doc = currentLyricsDoc();
    const off = [
      onPlayerChange(heard),
      onPracticeChange(heard),
      onLyricsChange(read),
      // Deleted from its own page: the Undo of the delete is the way back, not Resume.
      onDeletesChange(() => offer && deleted(offer.owner.place, offer.track.id) && dropOffer()),
    ];
    return () => {
      off.forEach((stop) => stop());
      if (host === ref) host = null;
      dropOffer();
      owner = null;
    };
  }, []);
  const band = useRef(h.bandId);
  useEffect(() => {
    if (band.current && band.current !== h.bandId) stopMusicForGood();
    band.current = h.bandId;
  }, [h.bandId]);
  useEffect(() => look(), [h.key]);
}

/** The player was started from the Repertoire's list or a song's page there: its song is one of the band's. */
export const usePlayerFromSongs = (): boolean =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => !!owner && (owner.place === 'songs' || owner.place.startsWith('song:')),
    () => false,
  );

/**
 * Two columns: the one the player belongs over. 'lead': the page that plays gave its place to another one,
 * its list is still there. 'trail': To practice, a list of its own beside Home. Null: over both.
 */
export const usePlayerSide = (): 'lead' | 'trail' | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => (where(owner) === 'list' ? 'lead' : owner?.place === 'practise' ? 'trail' : null),
    () => null,
  );

/** Test hook. */
export const __resetMusicPlace = (): void => {
  if (timer) clearTimeout(timer);
  timer = null;
  owner = null;
  offer = null;
  coming = null;
  withLyrics = null;
  wanted = null;
  startsFrom = null;
  closed = null;
  asked = null;
  last = null;
};
