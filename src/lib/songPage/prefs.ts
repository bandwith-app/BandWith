/**
 * How this person reads their songs, on every device of theirs (331): the view songs open on, what
 * the app learned of it, the chords over the words, whether they know the menus. This device keeps
 * its own copy and works from it; the account has the one of the last device that chose something.
 * What belongs to the device (text size, Fit the screen, a song's own key) never leaves it.
 */
import React from 'react';
import { supabase } from '@/lib/supabase';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { getIsNetworkOnline, subscribeNetworkStatus } from '@/lib/offline/networkState';
import { NONE, readHabit, type Habit } from './habit';

/** What songs open on, by this person's own choice or habit. */
export const OPENS_KEY = 'bw-song-opens';
/** The chords over the words, on every song. */
export const CHORDS_KEY = 'bw-song-chords';
/** The chart's repeat signs; 'off': every bar, in the order it is played. */
const REPEATS_KEY = 'bw-song-repeats';
/** What the band wrote on the songs (signs, styles, colors); 'off': the words and the chords alone. */
export const BAND_MARKS_KEY = 'bw-song-band-marks';
/** Chord shapes with the words, on every song; 'on': this person wants them. */
export const GUITAR_KEY = 'bw-song-guitar';
export const HABIT_KEY = 'bw-song-habit';
/** How many times this person opened the menus themselves. */
export const MENUS_KEY = 'bw-song-menus';
/** What Live and Practice open on (SongViews). */
const LIVE_KEY = 'bw-song-view';
const DIGITAL_KEY = 'bw-song-view-digital';
/** When something was last chosen here, and whose choices these are. */
const AT_KEY = 'bw-song-prefs-at';
const OWNER_KEY = 'bw-song-prefs-of';
const PLAIN = { opens: OPENS_KEY, chords: CHORDS_KEY, live: LIVE_KEY, digital: DIGITAL_KEY, repeats: REPEATS_KEY, band: BAND_MARKS_KEY, guitar: GUITAR_KEY } as const;
const ALL = [...Object.values(PLAIN), HABIT_KEY, MENUS_KEY, AT_KEY];
/** The choices kept here changed from outside this page: read them again. */
export const SONG_PREFS = 'bw:song-prefs';
/** Written a moment after the last choice. */
export const REST_MS = 2000;
/** Back in the app: the account is asked again, not at every glance. */
export const AGAIN_MS = 60_000;

export interface SongPrefs extends Partial<Record<keyof typeof PLAIN, string | null>> {
  /** When the last choice was made; 0: none yet. */
  at: number;
  habit: Habit;
  opened: number;
}

const get = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const put = (k: string, v: string | null) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* kept while the page is open */
  }
};

export const openedByHand = (): number => {
  try {
    return Number(JSON.parse(get(MENUS_KEY) ?? '').opened) || 0;
  } catch {
    return 0;
  }
};
export const keepOpenedByHand = (opened: number) => {
  put(MENUS_KEY, JSON.stringify({ opened }));
  songPrefsChanged();
};

/** Drawn as the band set it, whatever the person at this screen chose for themselves (the editor's preview). */
export const AsTheBand = React.createContext(false);

const repeatSigns = () => get(REPEATS_KEY) !== 'off';
const onPrefs = (l: () => void) => {
  window.addEventListener(SONG_PREFS, l);
  return () => window.removeEventListener(SONG_PREFS, l);
};
/** Charts keep their repeat signs (the usual way); off: written out in full, here, in Practice and in Live. */
export const useRepeatSigns = (): boolean => {
  const mine = React.useSyncExternalStore(onPrefs, repeatSigns, () => true);
  return React.useContext(AsTheBand) || mine;
};
export const keepRepeatSigns = (on: boolean) => {
  put(REPEATS_KEY, on ? null : 'off');
  songPrefsChanged();
  window.dispatchEvent(new Event(SONG_PREFS));
};

const bandMarks = () => get(BAND_MARKS_KEY) !== 'off';
/** The band's signs, styles and colors on the songs, here, in Practice and in Live. */
export const useBandMarks = (): boolean => {
  const mine = React.useSyncExternalStore(onPrefs, bandMarks, () => true);
  return React.useContext(AsTheBand) || mine;
};
export const keepBandMarks = (on: boolean) => {
  put(BAND_MARKS_KEY, on ? null : 'off');
  songPrefsChanged();
  window.dispatchEvent(new Event(SONG_PREFS));
};

const guitarChords = () => get(GUITAR_KEY) === 'on';
/** The shapes of a song's chords with its words, on every song, whatever the band shows. */
export const useGuitarChords = (): boolean => React.useSyncExternalStore(onPrefs, guitarChords, () => false);
export const keepGuitarChords = (on: boolean) => {
  put(GUITAR_KEY, on ? 'on' : null);
  songPrefsChanged();
  window.dispatchEvent(new Event(SONG_PREFS));
};

const here = (): SongPrefs => {
  const plain = Object.fromEntries(Object.entries(PLAIN).map(([f, k]) => [f, get(k)]));
  // Chosen before the account kept them: they count, less than any choice with its time.
  const old = Object.values(plain).some(Boolean) || !!get(HABIT_KEY) ? 1 : 0;
  return { ...plain, habit: readHabit(get(HABIT_KEY)), opened: openedByHand(), at: Number(get(AT_KEY)) || old };
};

// What is written on the bars in notes and figures (3.27, 3.28). This device only.
const PHRASES_KEY = 'bw-song-phrases';
const phrases = () => get(PHRASES_KEY) !== 'off';
export const usePhrases = (): boolean => React.useSyncExternalStore(onPrefs, phrases, () => true);
export const keepPhrases = (on: boolean) => {
  put(PHRASES_KEY, on ? null : 'off');
  window.dispatchEvent(new Event(SONG_PREFS));
};

/** What the account answered, whatever wrote it. */
const asPrefs = (x: unknown): SongPrefs => {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const plain = Object.fromEntries(Object.keys(PLAIN).map((f) => [f, typeof o[f] === 'string' ? o[f] : null]));
  return { ...plain, habit: readHabit(JSON.stringify(o.habit ?? null)), opened: Number(o.opened) || 0, at: Number(o.at) || 0 };
};

/** The last choice wins; a view said no to on any device, and a way in already learned, stay so. */
export function mergeSongPrefs(a: SongPrefs, b: SongPrefs): SongPrefs {
  const last = a.at >= b.at ? a : b;
  const no = [...new Set([...a.habit.no, ...b.habit.no])];
  return { ...last, habit: { ...last.habit, no }, opened: Math.max(a.opened, b.opened) };
}

const same = (a: SongPrefs, b: SongPrefs) => {
  const flat = (p: SongPrefs) => JSON.stringify([...Object.keys(PLAIN).map((f) => p[f as keyof typeof PLAIN] ?? null), p.habit.songs, [...p.habit.no].sort(), !!p.habit.learned, p.opened, p.at]);
  return flat(a) === flat(b);
};

const keepHere = (p: SongPrefs) => {
  for (const [f, k] of Object.entries(PLAIN)) put(k, p[f as keyof typeof PLAIN] ?? null);
  put(HABIT_KEY, p.habit === NONE ? null : JSON.stringify(p.habit));
  if (p.opened) put(MENUS_KEY, JSON.stringify({ opened: p.opened }));
  put(AT_KEY, p.at ? String(p.at) : null);
  window.dispatchEvent(new Event(SONG_PREFS));
};

let owner: string | null = null;
let timer = 0;
let asked = 0;
let running: Promise<void> | null = null;
onDeviceAccountLeaves(() => {
  owner = null;
  window.clearTimeout(timer);
});

/** The two copies made one. No answer (offline, before 331): this device goes on with its own. */
async function sync(uid: string): Promise<void> {
  if (!getIsNetworkOnline()) return;
  const { data, error } = await supabase.from('song_page_prefs').select('prefs').eq('user_id', uid).maybeSingle();
  if (error || owner !== uid) return;
  const account = asPrefs((data as { prefs?: unknown } | null)?.prefs);
  const mine = here();
  const both = mergeSongPrefs(mine, account);
  asked = Date.now();
  if (!same(both, mine)) keepHere(both);
  if (!same(both, account)) await supabase.from('song_page_prefs').upsert({ user_id: uid, prefs: both, updated_at: new Date().toISOString() } as never, { onConflict: 'user_id' });
}
const run = (uid: string) => {
  // One at a time: a choice made while it runs is sent by the next one.
  running = (running ?? Promise.resolve()).then(() => sync(uid)).catch(() => undefined);
  return running;
};

/** Something was chosen here. */
export function songPrefsChanged(): void {
  if (!owner) return;
  put(AT_KEY, String(Date.now()));
  const uid = owner;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = 0;
    void run(uid);
  }, REST_MS);
}

/** While somebody is signed in: at the start, after a choice, back online and back in the app. */
export function startSongPrefs(uid: string): () => void {
  // Somebody else's choices on this device are not this person's.
  const was = get(OWNER_KEY);
  if (was && was !== uid) {
    ALL.forEach((k) => put(k, null));
    window.dispatchEvent(new Event(SONG_PREFS));
  }
  put(OWNER_KEY, uid);
  owner = uid;
  void run(uid);
  const back = () => {
    if (document.visibilityState === 'hidden') {
      // Leaving with a choice not sent yet.
      if (timer) {
        window.clearTimeout(timer);
        timer = 0;
        void run(uid);
      }
    } else if (Date.now() - asked > AGAIN_MS) void run(uid);
  };
  document.addEventListener('visibilitychange', back);
  const off = subscribeNetworkStatus((on) => {
    if (on) void run(uid);
  });
  window.addEventListener('online', back);
  return () => {
    document.removeEventListener('visibilitychange', back);
    window.removeEventListener('online', back);
    off();
    window.clearTimeout(timer);
    timer = 0;
    if (owner === uid) owner = null;
  };
}
