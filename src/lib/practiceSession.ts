/**
 * Practice (the reader full screen, the song's recording playing): one song
 * from its page, or a whole setlist in order (cases 51, 52, 12-20).
 *
 * A setlist: the reader shows "2 of 3 · Rooftop set", Previous and Next, and
 * "Next: Valerie · Starts by itself"; when a song's recording (or, with no
 * recording, its run at the BPM) ends, the next one opens and starts by
 * itself. The songs, the place and the setlist's name live here; the reader
 * shows the song LyricsDoc gives it.
 *
 * The lyrics may be closed while a setlist plays (owner, 12-22, on a
 * computer): the setlist goes on by itself, from the mini player and from
 * the system's own media controls (mediaControls.ts), and the reader never
 * opens again over what the person is doing. A song with no recording has
 * nothing to play then: Previous, Next and the end of a song pass over it.
 * One whose recording can't play here (a Drive link in a browser, no internet) is passed over too
 * when the setlist came to it by itself; chosen in the mini player, it says why. When none further on
 * plays either (the signal is gone), it waits on the first that failed, for Resume.
 * With the reader open both are practiced at their BPM, as before.
 *
 * With the band's `song_page_v2` (Repertoire 2.0) a setlist is shown and played by the song page instead of
 * the reader (`page`): the page starts each song itself, counted in, and here is only which song it is on.
 * Closed while a recording plays, or with the phone locked, the setlist goes on from here as above.
 *
 * Every Practice also carries the song's score (case 46), its YouTube video
 * (49) and Spotify track (50), so the reader can show them.
 */
import { inPlay } from '@/lib/setMarks';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useSyncExternalStore } from 'react';
import { onPlayerChange, onPlayerEnded, playTrack, playerState, restartPlayer, stopPlayer, togglePlay } from './audioPlayer';
import type { SongChart } from './ireal';
import { openMarks } from './songPage/bandMarks';
import { currentLyricsDoc, onLyricsChange, openLyrics, type LyricsDoc } from './lyrics';
import { practiceSongOf } from './practiceFollow';
import type { SongView } from './songFormat';
import { filesOf, type SongAudio } from './songAudio';
import { onFilesTakenOff, takingOff } from './takenOffFiles';

/** A song row as Practice reads it (songs columns). */
export interface PracticeSongRow {
  id: string;
  band_id?: string | null;
  title: string;
  artist?: string | null;
  key?: string | null;
  lyrics?: string | null;
  chord_chart?: unknown;
  band_marks?: unknown;
  chart_url?: string | null;
  youtube_url?: string | null;
  spotify_id?: string | null;
  audio_url?: string | null;
  other_audio_url?: string | null;
  backing_track?: boolean | null;
  notes?: string | null;
  bpm?: number | null;
  time_signature?: string | null;
  line_timing?: unknown;
  duration_seconds?: number | null;
  count_in_bars?: number | null;
  pickup_beats?: number | null;
  /** In a setlist: its row there, and the key it is played in only there (330). */
  rowId?: string;
  setKey?: string | null;
  /** It is one of the setlist's Spares: the setlist never goes there by itself (366). */
  spare?: boolean;
  /** Who sings it there, when it isn't who usually does (setlist_songs.vocal_parts), as read with the setlist. */
  setSingers?: unknown;
  first_downbeat_ms?: unknown;
  arrangement?: unknown;
  track_arrangement?: unknown;
}

export interface PracticeSession {
  songs: PracticeSongRow[];
  index: number;
  /** The setlist's name (null: one song). */
  name: string | null;
  /** On a spare: the setlist's song it was left from (`songs` index), where Next and Previous go back. */
  from?: number;
  /** The setlist practiced (its page shows it is running). */
  setlistId?: string | null;
  /** Opened from its gig: its songs are sung by who sings them there. */
  gig?: boolean;
  view?: SongView;
  /** Its last song was played to the end. */
  done?: boolean;
  /** The song page shows it and plays it, not the reader. */
  page?: boolean;
  /** On the page, its song starts by itself: `n` is new each time, `wait` when the one before has just ended, `tap` once Play is pressed. */
  start?: { n: number; wait: boolean; tap?: boolean };
  /** The page's Back, when it was opened from somewhere else (a gig). */
  back?: () => void;
  /** Its page was closed by hand: the setlist goes on, also after Resume, and the page stays closed. */
  closed?: boolean;
}

/** At the end of a song the next one starts by itself: on until switched off. Of every setlist, until 2.1. */
export const GOES_ON_KEY = 'bw-setlist-goes-on';
/** Of one setlist, on this device: { setlist: on }. */
export const SETS_GO_ON_KEY = 'bw-setlists-go-on';
/** No more than this many are kept: the last ones chosen. */
const MOST_SETS = 200;
const setsGoOn = (): Record<string, boolean> => {
  try {
    const kept = JSON.parse(localStorage.getItem(SETS_GO_ON_KEY) || '{}');
    return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  } catch {
    return {};
  }
};
export const setlistGoesOn = (setlistId?: string | null): boolean => {
  const its = setlistId ? setsGoOn()[setlistId] : undefined;
  if (typeof its === 'boolean') return its;
  try {
    return localStorage.getItem(GOES_ON_KEY) !== 'off';
  } catch {
    return true;
  }
};
/** For the whole setlist: what was chosen after one of its songs is chosen again with it. */
export const setSetlistGoesOn = (setlistId: string | null | undefined, on: boolean): void => {
  try {
    if (!setlistId) return localStorage.setItem(GOES_ON_KEY, on ? 'on' : 'off');
    keepSongs(Object.entries(songsGoOn()).filter(([k]) => !k.startsWith(`${setlistId}:`)));
    const { [setlistId]: _was, ...others } = setsGoOn();
    localStorage.setItem(SETS_GO_ON_KEY, JSON.stringify(Object.fromEntries([...Object.entries(others), [setlistId, on] as const].slice(-MOST_SETS))));
  } catch {
    /* as it was */
  }
};

/** After one song of a setlist, on this device: { 'setlist:row': on }. Only songs with a backing track have it. */
export const SONGS_GO_ON_KEY = 'bw-set-songs-go-on';
const MOST_SONGS = 500;
const songsGoOn = (): Record<string, boolean> => {
  try {
    const kept = JSON.parse(localStorage.getItem(SONGS_GO_ON_KEY) || '{}');
    return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  } catch {
    return {};
  }
};
function keepSongs(all: [string, boolean][]): void {
  localStorage.setItem(SONGS_GO_ON_KEY, JSON.stringify(Object.fromEntries(all.slice(-MOST_SONGS))));
}
/** A song in its setlist: its row there, or the song where the row isn't saved yet. */
type SongThere = SongAudio & { id: string; rowId?: string };
const thereKey = (setlistId: string, song: SongThere) => `${setlistId}:${song.rowId ?? song.id}`;
/** What comes after it is its own choice: the band plays it over a file. */
export const hasTrack = (song: SongAudio): boolean => !!filesOf(song).track || !!(song.backing_track && song.audio_url);
/** When this song ends the next one starts by itself: chosen for it, or as its setlist. */
export const songGoesOn = (setlistId: string | null | undefined, song: SongThere | null | undefined): boolean => {
  const its = setlistId && song && hasTrack(song) ? songsGoOn()[thereKey(setlistId, song)] : undefined;
  return typeof its === 'boolean' ? its : setlistGoesOn(setlistId);
};
export const setSongGoesOn = (setlistId: string, song: SongThere, on: boolean): void => {
  const key = thereKey(setlistId, song);
  const others = Object.entries(songsGoOn()).filter(([k]) => k !== key);
  try {
    // As the setlist: nothing of its own to keep.
    keepSongs(on === setlistGoesOn(setlistId) ? others : [...others, [key, on]]);
  } catch {
    /* as it was */
  }
};

let session: PracticeSession | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
/** The song page is open on the setlist (it may be covered, or the phone locked). */
let pageOpen = false;
let starts = 0;
/** The page is there to show and play the song: open, and the app in front. */
const pageThere = () => pageOpen && (typeof document === 'undefined' || document.visibilityState !== 'hidden');
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(() => {
  session = null;
  pageOpen = false;
  emit();
});

/** A Spotify track as a link (songs.spotify_id is an id; a pasted link is kept). */
export function spotifyLink(idOrLink: string | null | undefined): string | null {
  const v = (idOrLink || '').trim();
  if (!v) return null;
  if (/^https:\/\/open\.spotify\.com\//.test(v)) return v;
  return /^[A-Za-z0-9]{10,40}$/.test(v) ? `https://open.spotify.com/track/${v}` : null;
}

/** What the reader shows for a song in Practice. */
export function practiceDocOf(
  song: PracticeSongRow,
  opts: { view?: SongView; chart?: SongChart | null; queue?: LyricsDoc['queue']; autoStart?: boolean; offline?: boolean } = {},
): LyricsDoc {
  const { chart, marks } = openMarks(song);
  return {
    songId: song.id,
    bandId: song.band_id ?? undefined,
    title: song.title,
    artist: song.artist,
    songKey: song.key,
    ...(song.setKey ? { setKey: song.setKey } : {}),
    lyrics: song.lyrics || '',
    chart: opts.chart !== undefined ? opts.chart : chart,
    marks,
    view: opts.view,
    notes: song.notes,
    // Follow the tempo: the line and the chord follow the recording, or the song's BPM.
    practice: practiceSongOf(song),
    // What the reader's own Play tells the player.
    played: { song, ...(song.setKey ? { setKey: song.setKey } : {}) },
    score: song.chart_url || null,
    video: song.youtube_url || null,
    spotify: spotifyLink(song.spotify_id),
    ...(opts.queue ? { queue: opts.queue } : {}),
    ...(opts.autoStart ? { autoStart: true } : {}),
    ...(opts.offline ? { offline: true } : {}),
  };
}

/** The reader is open on the setlist's song now (closed, or on another song: the setlist goes on without it). */
export const readerOnSession = (s: PracticeSession | null = session, doc: LyricsDoc | null = currentLyricsDoc()): boolean =>
  s?.page ? pageThere() : !!s && !!doc?.songId && doc.songId === s.songs[s.index]?.id && (!!doc.queue || s.songs.length < 2);

/** The song `delta` away: any song with the reader open, the nearest one with a recording without it. */
function songAt(s: PracticeSession, delta: 1 | -1, reader: boolean): number | null {
  // From a spare, either way goes back to where the setlist was.
  if (s.songs[s.index]?.spare) {
    const at = s.from ?? lastInSet(s.songs);
    return at >= 0 && (reader || s.songs[at].audio_url) ? at : null;
  }
  for (let i = s.index + delta; i >= 0 && i < s.songs.length; i += delta) if (!s.songs[i].spare && (reader || s.songs[i].audio_url)) return i;
  return null;
}

const lastInSet = (songs: PracticeSongRow[]): number => songs.reduce((at, x, i) => (x.spare ? at : i), -1);

/** The song before or after in the setlist (366: never a spare; from a spare, the one it was left from). */
export const practiceNeighbour = (s: PracticeSession, delta: 1 | -1): number | null => songAt(s, delta, true);

/** Which way a setlist can move now (null: one song, or nothing practiced). */
export function practiceSides(s: PracticeSession | null = session, doc: LyricsDoc | null = currentLyricsDoc()): { previous: boolean; next: boolean } | null {
  if (!s?.name || s.songs.length < 2) return null;
  const reader = readerOnSession(s, doc);
  return { previous: songAt(s, -1, reader) !== null, next: songAt(s, 1, reader) !== null };
}

/** The setlist is changing song: the one before, pausing on its way out, is not another song being played. */
let moving = false;
/** Which way to go on from a recording that can't play (null: chosen by hand in the app, it stays). */
let byItself: 1 | -1 | null = null;
/** The first of the recordings failing in a row. */
let failedFrom: number | null = null;
/** Gone back to that one, no other plays: if it starts and fails again it stays there (else round and round, nobody there). */
let retried = false;
// A file taken off its song: the setlist goes on with the one it has now.
onFilesTakenOff(({ songId, gone, now }) => {
  // The reader opened to practice it starts the new one too.
  const doc = currentLyricsDoc();
  if (doc?.songId === songId && doc.practice?.audio && gone.includes(doc.practice.audio)) openLyrics({ ...doc, practice: { ...doc.practice, audio: now ?? undefined }, autoStart: false });
  if (!session?.songs.some((s) => s.id === songId && s.audio_url && gone.includes(s.audio_url))) return;
  session = { ...session, songs: session.songs.map((s) => (s.id === songId && s.audio_url && gone.includes(s.audio_url) ? { ...s, audio_url: now } : s)) };
  emit();
});
/** The player before its last change: a recording paused, then failing, starts nothing. */
let wasPaused = false;
let unsubscribe: (() => void)[] = [];
/** While a setlist is practiced: its songs' ends, the player closed or given another song, the reader closed. */
function listen() {
  if (unsubscribe.length) return;
  unsubscribe = [
    // A song played to its end: the next one starts by itself.
    onPlayerEnded((trackId) => {
      if (session?.name && session.songs[session.index]?.id === trackId) practiceStep(1, { auto: true, ended: true });
    }),
    onPlayerChange(() => {
      const { track, status } = playerState();
      const paused = wasPaused;
      wasPaused = status === 'paused' || (status === 'error' && paused);
      if (status === 'playing') {
        // It plays: if it fails later, the setlist goes on forward.
        if (!retried) byItself = 1;
        failedFrom = null;
      } else if (status === 'error' && readerOnSession()) failedFrom = null;
      if (!session?.name || moving) return;
      const song = session.songs[session.index];
      // Another song was played, or the player closed (its X, the system's stop, Stage's own audio): the setlist ends.
      // (Open on its page it stays there, with or without music.)
      if (track ? track.id !== song?.id : !!song?.audio_url && !takingOff() && !(session.page && pageOpen)) leave();
      else if (session.done && status === 'playing') {
        session = { ...session, done: false };
        emit();
      } else if (status === 'error' && !paused && byItself && !readerOnSession()) {
        // Nobody is there to press Next: a recording that can't play doesn't stop the setlist.
        passOver(byItself);
      }
    }),
    onLyricsChange(() => {
      // The lyrics closed on a song with no recording, and no other song has one: nothing is left to play.
      if (session?.name && !session.page && !readerOnSession() && !session.songs.some((s) => s.audio_url)) endPractice();
    }),
  ];
}

/** The song's recording can't play: on to the next that does; none does: back to the first that failed. */
function passOver(delta: 1 | -1) {
  if (!session) return;
  const first = failedFrom ?? session.index;
  if (songAt(session, delta, false) !== null) {
    failedFrom = first;
    practiceStep(delta, { auto: true });
    return;
  }
  failedFrom = null;
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (first === session.index) {
    // The last song, and only its own file is at fault: the setlist was played to its end.
    if (delta > 0 && online) practiceStep(1, { auto: true });
    return;
  }
  byItself = null;
  retried = true;
  session = { ...session, index: first, done: false };
  emit();
  show({ reader: false });
}

function show(
  opts: { chart?: SongChart | null; auto?: boolean; offline?: boolean; play?: ((song: PracticeSongRow) => void) | null; reader?: boolean } = {},
) {
  if (!session) return;
  const { songs, index, name } = session;
  const song = songs[index];
  if (!song) return;
  const p = playerState();
  if (session.page && pageThere()) {
    // The page plays: only another song still in the player goes.
    if (p.track && p.track.id !== song.id) {
      moving = true;
      try {
        stopPlayer();
      } finally {
        moving = false;
      }
    }
    return;
  }
  moving = true;
  try {
    if (song.audio_url) {
      // Its recording, not another file of it still in the player (replaced since it was loaded).
      const loaded = opts.play === null || (p.track?.id === song.id && (p.ref ?? song.audio_url) === song.audio_url && p.status !== 'error');
      if (!loaded) {
        if (opts.play) opts.play(song);
        else playSong(song);
      } else if (name) restartPlayer();
    } else if (name && p.track && p.track.id !== song.id) {
      // The setlist moved on to a song with no recording: the one before doesn't stay in the player.
      stopPlayer();
    }
  } finally {
    moving = false;
  }
  if (opts.reader !== false) openReader(opts);
}

const playSong = (song: PracticeSongRow) =>
  void playTrack({ id: song.id, title: song.title, artist: song.artist, lyrics: song.lyrics, bandId: song.band_id, song, setKey: song.setKey }, song.audio_url!);

/** The page of the setlist's song, asked for by the mini player or by Resume: the Repertoire opens it (takePracticePage). */
export const PRACTICE_PAGE = 'bw:practice-page';
let pageAsked = false;
function askForPage() {
  pageAsked = true;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PRACTICE_PAGE));
}
/** Once: the page was asked for. */
export function takePracticePage(): boolean {
  const asked = pageAsked && !!session?.page;
  pageAsked = false;
  if (asked) pageOpen = true;
  if (asked && session?.closed) {
    session = { ...session, closed: undefined };
    emit();
  }
  return asked;
}

/**
 * Back from the page: a recording goes on in the mini player, over the setlist; without one, it is over.
 * `left`: not by hand, the Repertoire itself is leaving the screen. Resume brings the page back then.
 */
export function closePracticePage(left = false): void {
  const was = pageOpen;
  pageOpen = false;
  if (!session?.page) return;
  if (playerState().track?.id !== session.songs[session.index]?.id) session = null;
  else session = { ...session, start: undefined, ...(was && !left ? { closed: true } : {}) };
  emit();
}

function openReader(opts: { chart?: SongChart | null; auto?: boolean; offline?: boolean } = {}) {
  const song = session?.songs[session.index];
  if (!session || !song) return;
  if (session.page) return askForPage();
  const { songs, index, name, view } = session;
  const after = songAt(session, 1, true);
  const queue = name && songs.length > 1 ? { index, total: inPlay(songs).length, name, next: after === null ? null : songs[after].title, ...(songs[index]?.spare ? { spare: true } : {}) } : null;
  openLyrics(practiceDocOf(song, { view, chart: opts.chart, queue, autoStart: opts.auto, offline: opts.offline }));
}

/**
 * Practice `songs[index]`: the reader opens on it, its recording plays. With
 * a setlist's name, the reader shows where it is in the setlist and the
 * next song starts by itself at the end of each one.
 */
export function startPractice(
  songs: PracticeSongRow[],
  index = 0,
  opts: {
    name?: string | null;
    setlistId?: string | null;
    view?: SongView;
    chart?: SongChart | null;
    offline?: boolean;
    /** How the page plays a recording (the song page's own Play; null: it is loaded already); default: the player. */
    play?: ((song: PracticeSongRow) => void) | null;
    /** Shown and played by the song page; `start`: the song starts by itself, counted in ('tap': once Play is pressed there). */
    page?: boolean;
    start?: boolean | 'tap';
    back?: () => void;
    gig?: boolean;
  } = {},
): void {
  if (!songs.length) return;
  // Going to a spare: where the setlist was, if it was already running.
  const was = session && opts.setlistId && session.setlistId === opts.setlistId ? session : null;
  const left = was ? (was.songs[was.index]?.spare ? (was.from === undefined ? undefined : was.songs[was.from]) : was.songs[was.index]) : undefined;
  const from = left ? songs.findIndex((x) => !x.spare && (left.rowId ? x.rowId === left.rowId : x.id === left.id)) : -1;
  byItself = null;
  failedFrom = null;
  retried = false;
  session = { songs, index: Math.max(0, Math.min(songs.length - 1, index)), name: opts.name ?? null, setlistId: opts.setlistId ?? null, view: opts.view, ...(from >= 0 ? { from } : {}) };
  if (opts.page) session = { ...session, page: true, back: opts.back, ...(opts.gig ? { gig: true } : {}), ...(opts.start ? { start: { n: ++starts, wait: false, ...(opts.start === 'tap' ? { tap: true } : {}) } } : {}) };
  pageOpen = !!opts.page;
  pageAsked = false;
  if (session.name) listen();
  emit();
  show({ chart: opts.chart, offline: opts.offline, play: opts.play });
}

/**
 * The setlist's previous or next song (`auto`: the one before ended; it starts
 * by itself). The reader follows when it is open on the setlist; closed, it
 * stays closed.
 */
export function practiceStep(delta: 1 | -1, opts: { auto?: boolean; /** The song has just ended. */ ended?: boolean } = {}): boolean {
  if (!session) return false;
  if (opts.ended && session.page && !songGoesOn(session.setlistId, session.songs[session.index])) return false;
  // A spare that ends starts nothing by itself.
  if (opts.auto && session.songs[session.index]?.spare) return false;
  const reader = !session.name || readerOnSession();
  const next = songAt(session, delta, reader);
  if (next === null) {
    if (opts.auto && delta > 0 && session.name && !session.done) {
      session = { ...session, done: true };
      emit();
    }
    return false;
  }
  byItself = opts.auto ? delta : null;
  if (!opts.auto) failedFrom = null;
  retried = false;
  session = { ...session, from: session.songs[next]?.spare ? session.index : undefined, index: next, done: false, start: session.page && reader && opts.auto ? { n: ++starts, wait: !!opts.ended } : undefined };
  emit();
  show({ auto: opts.auto, reader });
  return true;
}

/**
 * The setlist practiced was changed and saved: it goes on in the new order, from the song it is on.
 * A song taken out while it plays: the setlist stays as it was started.
 */
export function updatePractice(setlistId: string, songs: PracticeSongRow[], name: string): void {
  const s = session;
  if (!s?.name || s.setlistId !== setlistId) return;
  const key = (list: PracticeSongRow[], n: string) => JSON.stringify([n, list.map((x) => [x.id, x.title, x.audio_url ?? null, x.rowId ?? null, x.setKey ?? null, !!x.spare])]);
  if (key(songs, name) === key(s.songs, s.name)) return;
  const now = s.songs[s.index]?.id;
  const at = songs.map((x, i) => (x.id === now ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return;
  // In the setlist more than once: the one nearest to where it was.
  const index = at.reduce((a, b) => (Math.abs(b - s.index) < Math.abs(a - s.index) ? b : a));
  failedFrom = null;
  const left = s.from === undefined ? undefined : s.songs[s.from];
  const from = left ? songs.findIndex((x) => !x.spare && (left.rowId ? x.rowId === left.rowId : x.id === left.id)) : -1;
  session = { ...s, songs, name, index, from: from >= 0 ? from : undefined };
  emit();
}

/** A song's key changed in the setlist being practiced: its page shows it at once. */
export function keyInPractice(rowId: string, key: string | null): void {
  if (!session?.songs.some((x) => x.rowId === rowId && (x.setKey ?? null) !== key)) return;
  session = { ...session, songs: session.songs.map((x) => (x.rowId === rowId ? { ...x, setKey: key } : x)) };
  emit();
}

/** The setlist's song in the reader again (the mini player's Lyrics): the music goes on. */
export const openPracticeReader = (): void => openReader();

/** Resume on the setlist's page: the recording plays on; one that failed is tried again; none: its song opens in the reader. */
export function resumePractice(): void {
  const song = session?.songs[session.index];
  if (!song) return;
  if (!song.audio_url) openReader();
  else if (playerState().track?.id !== song.id || playerState().status === 'error') {
    // Failed, or given a recording since the setlist stopped on it.
    byItself = null;
    retried = false;
    playSong(song);
  }
  else togglePlay();
}

/** The app went behind while the page was about to start its song: nobody sees a count, the recording starts at once. False: it has none. */
export function playPracticeSong(): boolean {
  const song = session?.songs[session.index];
  if (!song?.audio_url) return false;
  playSong(song);
  return true;
}

/** The session is over: the reader, if open on it, keeps its song on its own. */
function leave() {
  const doc = !session?.page && readerOnSession() ? currentLyricsDoc() : null;
  // Its page is still open: only the music is over.
  if (session?.page && pageOpen && !session.start) return;
  session = session?.page && pageOpen ? { ...session, start: undefined } : null;
  emit();
  if (doc) openLyrics({ ...doc, queue: null, autoStart: false });
}

/** A session left (musicPlace.ts), as it was: `play` starts its song where it stopped. */
export function returnToPractice(was: PracticeSession, play: () => void): void {
  byItself = null;
  failedFrom = null;
  retried = false;
  session = was.start ? { ...was, start: undefined } : was;
  if (session.name) listen();
  if (session.page && !session.closed) askForPage();
  moving = true;
  try {
    emit();
    play();
  } finally {
    moving = false;
  }
}

/** Close the player: the setlist practiced ends with it. */
export function endPractice(): void {
  leave();
  stopPlayer();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => session;
/** The session now, and its changes, outside React (mediaControls). */
export const practiceSession = get;
export const onPracticeChange = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const usePracticeSession = (): PracticeSession | null => useSyncExternalStore(subscribe, get, get);

/** Test hook. */
export const __resetPracticeSession = () => {
  session = null;
  pageOpen = false;
  pageAsked = false;
  unsubscribe.forEach((off) => off());
  unsubscribe = [];
  emit();
};
