/**
 * A setlist made with the free setlist maker on bandwith.fun, on its way into
 * the app: the site links to `…/?start=signup&src=tool-setlist#setlist=<code>`
 * (site/src/ui/setlistMaker/model.ts, `encode`: base64url of a short JSON).
 *
 * The code is taken off the address before anything else runs (main.tsx, via
 * siteSetlistCapture.ts), so it never reaches analytics, crash reports or the
 * server. What it holds is read here, strictly: it is anybody's input.
 *
 * The decoded list waits on this device for 30 days, through the sign-up (the
 * email code, Google / Apple leaving the page and returning). One list waits
 * at a time, the newest. Its key is deliberately not `bw:…`: signing out
 * wipes the account's `bw:` keys, and this list is nobody's account yet. It
 * belongs to the device until it is added to a band, then it is gone. Once an
 * account has answered ("Not now", or a save begun) it is that account's: no
 * other one is offered it. What a save began is remembered per band.
 *
 * After it is added, only a hash of the code, the band and the setlist id are
 * kept, so the same link offers "Open setlist" instead of a second copy.
 */
import { listIdentity } from './songListImport';
import type { SongChart } from './ireal';

export const SITE_SETLIST_KEY = 'bw-site-setlist';
/** The code between index.html and the app (the same name is written there). */
const CODE_KEY = 'bw-site-setlist-code';
export const SITE_SETLIST_HASH = '#setlist=';
/** Lists already added: hashes and ids, never a title. */
export const SITE_SETLIST_ADDED_KEY = 'bw-site-setlist-added';
/** First in the description of a setlist that came from the website (invisible): only those show it. */
export const SITE_MARK = '\u2063';

/**
 * The description of such a setlist: how many sets came in, who the list was
 * for, then one line per set, each part behind the mark.
 */
export const siteAbout = (sets: number, header: readonly string[], lines: readonly string[]): string =>
  SITE_MARK + [String(sets), header.join('\n'), lines.join('\n')].join(SITE_MARK);

/**
 * What the setlist's screen shows of it: the set lines only while there are
 * still as many sets. Null when the description is not from the website.
 */
export function siteAboutText(description: unknown, setsNow: number): string | null {
  if (typeof description !== 'string' || !description.startsWith(SITE_MARK)) return null;
  const [sets, header = '', lines = ''] = description.slice(SITE_MARK.length).split(SITE_MARK);
  return [header, Number(sets) === setsNow ? lines : ''].filter(Boolean).join('\n').trim();
}

/** The waiting list changed (arrived, answered, used). */
export const SITE_SETLIST_EVENT = 'bw:site-setlist';
/** "Add" in Songs & setlists: the sheet again, though it was put off. */
export const SITE_SETLIST_OPEN_EVENT = 'bw:site-setlist-open';

const KEEP_MS = 30 * 86_400_000;
/** The site's own limits (model.ts MAX): anything past them is cut. */
const MAX = { code: 260_000, sets: 8, rows: 60, songs: 240, title: 100, note: 60, key: 12, line: 60, name: 30, len: 35_999, target: 300, rest: 120 };

export interface SiteSong {
  title: string;
  /** Seconds. */
  duration?: number;
  key?: string;
  bpm?: number;
  note?: string;
}

export interface SiteSet {
  name: string;
  /** Minutes the set should last. */
  target: number | null;
  /** The break after it, in minutes. */
  rest: number;
  songs: SiteSong[];
  /** Where the encore starts in `songs`. */
  encoreAt?: number;
}

export interface SiteList {
  band: string;
  event: string;
  sets: SiteSet[];
}

/** What the person gave for a song in the onboarding, over the list's own. */
export interface SiteSongDetails {
  artist?: string;
  key?: string;
  bpm?: number;
  duration?: number;
  genre?: string;
  lyrics?: string;
  chordChart?: SongChart;
}

/** What a save into one band has begun: its ids, made here, so a retry never makes a second one. */
export interface SiteProgress {
  setlistId: string;
  /** Ids of the songs this list adds, by title key. */
  songIds: Record<string, string>;
  /** The songs kept (some were taken off in the onboarding); none: all. */
  include?: string[];
  /** What was typed about them, by title key. */
  own?: Record<string, SiteSongDetails>;
  /** Archived songs a save brought back (or was about to). */
  restored?: string[];
}

export interface WaitingSiteSetlist {
  v: 1;
  id: string;
  at: number;
  /** Of the code in the link. */
  hash: string;
  list: SiteList;
  /** Accounts not asked at start any more ("Not now", or closed twice). */
  later: string[];
  /** The account that answered: the only one offered the list from then on. */
  owner?: string;
  /** Times each account closed the sheet without answering. */
  closed?: Record<string, number>;
  progress: Record<string, SiteProgress>;
}

/* ── reading the code ── */

// Control characters and the marks that turn text around: never part of a name (the site's rule).
const ODD = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060\u2063\u2066-\u2069\ufeff]/g;
/** Half characters → U+FFFD; older WebViews have no toWellFormed. */
const wellFormed = (s: string): string => {
  const native = (String.prototype as { toWellFormed?: () => string }).toWellFormed;
  // A whole pair is matched first and kept; a half on its own is replaced (no lookbehind: old Safari).
  return native ? native.call(s) : s.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (m) => (m.length === 2 ? m : '\ufffd'));
};
const text = (v: unknown, max: number): string =>
  typeof v === 'string' ? [...wellFormed(v.slice(0, max * 4)).replace(ODD, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim() : '';
const whole = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && Math.round(v) >= lo && Math.round(v) <= hi ? Math.round(v) : undefined;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const cleanSong = (v: unknown): SiteSong | null => {
  const s = obj(v);
  const title = text(s.title, MAX.title);
  if (!title) return null;
  const out: SiteSong = { title };
  const duration = whole(s.duration, 1, MAX.len);
  const key = text(s.key, MAX.key);
  const bpm = whole(s.bpm, 20, 400);
  const note = text(s.note, MAX.note);
  if (duration) out.duration = duration;
  if (key) out.key = key;
  if (bpm) out.bpm = bpm;
  if (note) out.note = note;
  return out;
};

/** The one check, for a link and for what was kept on the device. Null: no song in it. */
function cleanList(v: unknown): SiteList | null {
  const l = obj(v);
  let room = MAX.songs;
  const sets = arr(l.sets)
    .slice(0, MAX.sets)
    .map((value): SiteSet => {
      const set = obj(value);
      const songs: SiteSong[] = [];
      let encoreAt: number | undefined;
      const rows = arr(set.songs).slice(0, MAX.rows);
      const marked = whole(set.encoreAt, 0, MAX.rows);
      rows.forEach((row, i) => {
        if (marked === i) encoreAt = songs.length;
        const song = cleanSong(row);
        if (song && room > 0) {
          songs.push(song);
          room -= 1;
        }
      });
      return {
        name: text(set.name, MAX.name),
        target: whole(set.target, 1, MAX.target) ?? null,
        rest: whole(set.rest, 0, MAX.rest) ?? 0,
        songs,
        ...(encoreAt !== undefined && encoreAt < songs.length ? { encoreAt } : {}),
      };
    });
  if (!sets.some((s) => s.songs.length)) return null;
  return { band: text(l.band, MAX.line), event: text(l.event, MAX.line), sets };
}

/** The code of a `#setlist=` link → the list, or null. Never throws. */
export function decodeSiteSetlist(code: unknown): SiteList | null {
  try {
    if (typeof code !== 'string' || !code || code.length > MAX.code || !/^[\w-]+$/.test(code)) return null;
    const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    const v: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    // [version, band, event, gap, flags, [[set name, target, break, rows]]]
    if (!Array.isArray(v) || v[0] !== 1 || !Array.isArray(v[5])) return null;
    const sets = v[5].slice(0, MAX.sets).map((value) => {
      const [name, target, rest, list] = arr(value);
      const songs: unknown[] = [];
      let encoreAt: number | undefined;
      for (const row of arr(list).slice(0, MAX.rows)) {
        // A row: 0 is the encore line, a string a song with only a title.
        if (row === 0) {
          encoreAt ??= songs.length;
          continue;
        }
        const [title, duration, key, bpm, note] = typeof row === 'string' ? [row] : arr(row);
        const song = cleanSong({ title, duration, key, bpm, note });
        if (song) songs.push(song);
      }
      return { name, target, rest, songs, encoreAt };
    });
    return cleanList({ band: v[1], event: v[2], sets });
  } catch {
    return null;
  }
}

/* ── the list, as the app's setlist holds it ── */

/** The same song, however it is written; a title of only symbols stays itself. */
export const siteTitleKey = (title: string): string => {
  const key = listIdentity(title);
  return key === '|' ? `${title.trim().toLowerCase()}|` : key;
};

/** Each song once, in the order it first comes. */
export function siteTitles(list: SiteList): { key: string; song: SiteSong }[] {
  const seen = new Map<string, SiteSong>();
  for (const set of list.sets) for (const song of set.songs) if (!seen.has(siteTitleKey(song.title))) seen.set(siteTitleKey(song.title), song);
  return [...seen].map(([key, song]) => ({ key, song }));
}

/**
 * The running order with set numbers 1, 2, …. The app has no encore line, so
 * the encore of a set becomes a set of its own right after it: the boundary
 * stays on screen. `include`: only these songs (title keys).
 */
export function siteSetlistRows(list: SiteList, include?: ReadonlySet<string>): SiteRow[] {
  const out: SiteRow[] = [];
  let number = 0;
  list.sets.forEach((set, from) => {
    const at = set.encoreAt ?? set.songs.length;
    [set.songs.slice(0, at), set.songs.slice(at)].forEach((part, half) => {
      const rows = part.map((song) => ({ key: siteTitleKey(song.title), song })).filter((r) => !include || include.has(r.key));
      if (!rows.length) return;
      number += 1;
      out.push(...rows.map((r) => ({ ...r, set: number, from, encore: half === 1 })));
    });
  });
  return out;
}

export interface SiteRow {
  key: string;
  song: SiteSong;
  /** The app's set number. */
  set: number;
  /** The list's set it comes from. */
  from: number;
  encore: boolean;
}

/** The app set numbers that are an encore of the list. */
export const siteEncoreSets = (list: SiteList, include?: ReadonlySet<string>): number[] => [
  ...new Set(siteSetlistRows(list, include).filter((r) => r.encore).map((r) => r.set)),
];

/** How many songs, counted the same way everywhere: each title once, of those kept. */
export const siteSongCount = (list: SiteList, include?: readonly string[]): number =>
  siteTitles(list).filter((x) => !include || include.includes(x.key)).length;

/* ── on this device ── */

/** Where the list is held when storage refuses it: this visit only. */
let memory: WaitingSiteSetlist | null = null;

const changed = () => {
  try {
    window.dispatchEvent(new Event(SITE_SETLIST_EVENT));
  } catch {
    /* no window */
  }
};

function write(entry: WaitingSiteSetlist): void {
  try {
    localStorage.setItem(SITE_SETLIST_KEY, JSON.stringify(entry));
    memory = null;
  } catch {
    memory = entry;
  }
  changed();
}

function remove(): void {
  memory = null;
  try {
    localStorage.removeItem(SITE_SETLIST_KEY);
  } catch {
    /* storage blocked */
  }
  changed();
}

export function waitingSiteSetlist(now = Date.now()): WaitingSiteSetlist | null {
  let entry = memory;
  if (!entry) {
    try {
      const raw = localStorage.getItem(SITE_SETLIST_KEY);
      entry = raw ? (JSON.parse(raw) as WaitingSiteSetlist) : null;
    } catch {
      return null;
    }
  }
  if (!entry) return null;
  const list = entry.v === 1 && typeof entry.id === 'string' && typeof entry.at === 'number' ? cleanList(entry.list) : null;
  if (!list || now - entry.at > KEEP_MS) {
    remove();
    return null;
  }
  return {
    v: 1,
    id: entry.id,
    at: entry.at,
    hash: typeof entry.hash === 'string' ? entry.hash : '',
    list,
    later: arr(entry.later).filter((x): x is string => typeof x === 'string'),
    ...(typeof entry.owner === 'string' ? { owner: entry.owner } : {}),
    closed: obj(entry.closed) as Record<string, number>,
    progress: obj(entry.progress) as Record<string, SiteProgress>,
  };
}

/** The list as `userId` may have it: nobody else's once an account answered. */
export function offeredSiteSetlist(userId: string | null | undefined): WaitingSiteSetlist | null {
  const entry = waitingSiteSetlist();
  return entry && userId && (!entry.owner || entry.owner === userId) ? entry : null;
}

/** Signing out, or deleting the account: what that person typed for the songs leaves the device. */
export function forgetSiteSetlistTyped(userId: string | null | undefined): void {
  const entry = waitingSiteSetlist();
  if (!entry || (entry.owner && entry.owner !== userId)) return;
  if (!Object.values(entry.progress).some((p) => p?.own)) return;
  write({ ...entry, progress: Object.fromEntries(Object.entries(entry.progress).map(([band, { own: _gone, ...rest }]) => [band, rest])) });
}

export const clearSiteSetlist = (id?: string): void => {
  if (!id || waitingSiteSetlist()?.id === id) remove();
};

/** Back to waiting (Undo), unless a newer one arrived meanwhile. */
export function restoreSiteSetlist(entry: WaitingSiteSetlist, userId: string): void {
  const now = waitingSiteSetlist();
  if (now && now.id !== entry.id) return;
  write({ ...entry, owner: userId, later: [...new Set([...entry.later, userId])], progress: {} });
}

/** "Not now": an answer. */
export function putOffSiteSetlist(userId: string): void {
  const entry = waitingSiteSetlist();
  if (entry) write({ ...entry, owner: userId, later: [...new Set([...entry.later, userId])] });
}

/** Closed without an answer (scrim, Back): offered once more at the next start. */
export function closeSiteSetlistForNow(userId: string): void {
  const entry = waitingSiteSetlist();
  if (!entry) return;
  const times = (entry.closed?.[userId] ?? 0) + 1;
  write({
    ...entry,
    closed: { ...entry.closed, [userId]: times },
    later: times >= 2 ? [...new Set([...entry.later, userId])] : entry.later,
  });
}

export function saveSiteProgress(id: string, bandId: string, progress: SiteProgress, userId?: string | null): void {
  const entry = waitingSiteSetlist();
  if (entry?.id === id) write({ ...entry, ...(userId ? { owner: userId } : {}), progress: { ...entry.progress, [bandId]: progress } });
}

/* ── lists already added ── */

export interface AddedSiteSetlist {
  /** Hash of the code. */
  h: string;
  /** Band id. */
  b: string;
  /** Setlist id. */
  s: string;
}

const addedAll = (): AddedSiteSetlist[] => {
  try {
    return arr(JSON.parse(localStorage.getItem(SITE_SETLIST_ADDED_KEY) || '[]')).filter(
      (x): x is AddedSiteSetlist => typeof obj(x).h === 'string' && typeof obj(x).b === 'string' && typeof obj(x).s === 'string',
    );
  } catch {
    return [];
  }
};

const keepAdded = (all: AddedSiteSetlist[]) => {
  try {
    localStorage.setItem(SITE_SETLIST_ADDED_KEY, JSON.stringify(all.slice(-10)));
  } catch {
    /* storage blocked */
  }
};

export const addedSiteSetlists = (hash: string): AddedSiteSetlist[] => (hash ? addedAll().filter((x) => x.h === hash) : []);

export function rememberAddedSiteSetlist(hash: string, bandId: string, setlistId: string): void {
  if (hash) keepAdded([...addedAll().filter((x) => x.h !== hash || x.b !== bandId), { h: hash, b: bandId, s: setlistId }]);
}

export const forgetAddedSiteSetlist = (hash: string, bandId: string): void =>
  keepAdded(addedAll().filter((x) => x.h !== hash || x.b !== bandId));

/** Short and one-way enough to tell two links apart (FNV-1a, two seeds). */
function hashOf(code: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < code.length; i += 1) {
    const c = code.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x811c9dc5);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${code.length.toString(36)}`;
}

const taken = (): void => {
  try {
    window.sessionStorage.removeItem(CODE_KEY);
  } catch {
    /* storage blocked */
  }
};

/** Takes `#setlist=` off the address and keeps what it holds. Never throws. */
export function captureSiteSetlist(now = Date.now()): void {
  try {
    // At start-up the script in index.html has it already, off the address before any other script.
    const held = window as { __bwSiteSetlist?: string };
    let code = held.__bwSiteSetlist;
    delete held.__bwSiteSetlist;
    try {
      code ??= window.sessionStorage.getItem(CODE_KEY) ?? undefined;
    } catch {
      /* storage blocked */
    }
    const { hash, pathname, search } = window.location;
    if (hash.startsWith(SITE_SETLIST_HASH)) {
      window.history.replaceState(window.history.state, '', pathname + search);
      code = hash.slice(SITE_SETLIST_HASH.length);
    }
    if (!code) return;
    const list = decodeSiteSetlist(code);
    if (!list) return taken();
    const before = waitingSiteSetlist(now);
    // The same link opened again: the same entry, with what it had already begun.
    const same = before && JSON.stringify(before.list) === JSON.stringify(list) ? before : null;
    write({ v: 1, id: same?.id ?? `${now.toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`, at: now, hash: hashOf(code), list, later: [], progress: same?.progress ?? {} });
    taken();
  } catch {
    /* a link we can't read is only a link */
  }
}
