/**
 * The band's digital scores on this device (320): which songs have one, who
 * plays what, and the files, read from the device first so a part opens at a
 * venue with no signal.
 *
 * - A file never changes at its path (a corrected score is another file), so
 *   the copy kept is always the right one. When the score is corrected, the
 *   new file comes down at once, and the old one stays until it is here.
 * - Everything is kept under the person and the band in the offline cache:
 *   signing out clears it like the rest, leaving the band or "Delete all"
 *   through dropScores.
 * - With `digital_scores` off for the band, nothing is asked and nothing shows.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchBandFlags, knownFlags, resolveFlag, useBandFlag } from '@/lib/flags';
import { keepEngraver } from './engraver';
import { getCacheKey, getOfflineItem, listOfflineKeys, MY_SPACE_KEY, removeOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { patience, READ_SLOW_MS, serverReachable } from '@/lib/readDeadline';
import { useOptionalAuth } from '@/lib/AuthContext';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { musicXmlText } from '@/lib/musicxml';
import { playableChart } from '@/lib/practiceFollow';
import { noteRoomMade } from '@/lib/deviceRoom';
import { onReadChange, readAWhile, readNow } from '@/lib/readNow';
import { asAnchor } from './move';
import type { ScoreForm, ScorePart, SongScore } from './parts';

export type { SongScore };

export const SCORE_BUCKET = 'song-scores';

/** All of them: `anchor` comes with 346, and naming it would fail on a database without it. */
const COLUMNS = '*, song_score_players(user_id, part_id)';

/** A stored form Live can play out (as playableChart: anything else is not followed). */
const asForm = (v: unknown): ScoreForm | null =>
  !!v && typeof v === 'object' && Array.isArray((v as ScoreForm).measures) && playableChart((v as ScoreForm).chart) ? (v as ScoreForm) : null;

export function scoreFromRow(row: Record<string, unknown>): SongScore {
  const players = Array.isArray(row.song_score_players) ? (row.song_score_players as { user_id: string; part_id: string }[]) : [];
  return {
    songId: String(row.song_id),
    bandId: String(row.band_id),
    path: String(row.path),
    fileName: (row.file_name as string | null) ?? null,
    parts: Array.isArray(row.parts) ? (row.parts as ScorePart[]) : [],
    form: asForm(row.form),
    ...(asAnchor(row.anchor) ? { anchor: asAnchor(row.anchor)! } : {}),
    source: row.source === 'photo' ? 'photo' : 'file',
    updatedAt: String(row.updated_at ?? ''),
    players: Object.fromEntries(players.map((p) => [p.user_id, p.part_id])),
  };
}

// ── Which songs have one ──

const rowKey = (userId: string | null | undefined, bandId: string, songId: string) => getCacheKey(userId, bandId, `score:${songId}`);
const fileKey = (userId: string | null | undefined, path: string) => getCacheKey(userId, path.split('/')[0], `score_file:${path}`);

/** Read this session: person:song → its score, or null when it has none. */
const known = new Map<string, SongScore | null>();
const seen = (userId: string | null | undefined, songId: string) => `${userId ?? ''}:${songId}`;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Supabase answers a filter in the address: this many songs at a time. */
const CHUNK = 60;

async function fetchScores(songIds: string[]): Promise<SongScore[]> {
  const out: SongScore[] = [];
  for (let i = 0; i < songIds.length; i += CHUNK) {
    const { data, error } = await supabase.from('song_scores').select(COLUMNS).in('song_id', songIds.slice(i, i + CHUNK));
    if (error) throw error;
    out.push(...((data ?? []) as Record<string, unknown>[]).map(scoreFromRow));
  }
  return out;
}

/** "Delete all", or a band left, while something is on its way: what was asked before is not written after. */
const drops = new Map<string, number>();
const dropsOf = (userId: string | null | undefined, bandId: string) => drops.get(`${userId ?? ''}:${bandId}`) ?? 0;
const stillKept = (userId: string | null | undefined, bandId: string) => {
  const all = `${userId ?? ''}:*`;
  const at = [drops.get(all) ?? 0, dropsOf(userId, bandId)];
  return () => (drops.get(all) ?? 0) === at[0] && dropsOf(userId, bandId) === at[1];
};

/** Nothing deleted since this was called: with "Delete all", or (`bandId`) by leaving the band? */
export const scoresKeptSince = (userId: string, bandId = '*'): (() => boolean) => stillKept(userId, bandId);

/** Is this file of the song on the device? */
const hasFile = async (userId: string | null | undefined, score: SongScore) =>
  (await listOfflineKeys(getCacheKey(userId, score.bandId, `score_file:${score.bandId}/${score.songId}/`))).includes(fileKey(userId, score.path));

/** One of these songs has a score, as far as this device knows, and its file isn't here. */
export async function scoresMissing(userId: string, bandId: string, songIds: readonly string[]): Promise<boolean> {
  if (!resolveFlag('digital_scores', knownFlags(bandId))) return false;
  const files = new Set(await listOfflineKeys(getCacheKey(userId, bandId, `score_file:${bandId}/`)));
  for (const id of new Set(songIds)) {
    const k = seen(userId, id);
    const score = known.has(k) ? known.get(k) : await getOfflineItem<SongScore>(rowKey(userId, bandId, id));
    if (score && !files.has(fileKey(userId, score.path))) return true;
  }
  return false;
}

/** What was read again and is the same stays the same object: nobody showing it draws it again. */
const sameAs = <V,>(had: V | null | undefined, now: V): V => (had && JSON.stringify(had) === JSON.stringify(now) ? had : now);

/**
 * Reads these songs' scores: the device's own first (a venue's signal can hang
 * for a minute), then the server's. True when the server answered and every
 * file that took the place of one kept here is here too. `may`: as keepScores'.
 */
export const loadScores = async (...asked: Parameters<typeof askScores>): Promise<boolean> => (await askScores(...asked)) === true;

/** loadScores, telling a corrected score whose file isn't here (false) from a server that didn't answer (null). */
export async function askScores(userId: string | null | undefined, bandId: string, songIds: readonly string[], may: () => boolean = () => true): Promise<boolean | null> {
  const ids = [...new Set(songIds)];
  if (!ids.length) return true;
  const kept = stillKept(userId, bandId);
  let shown = false;
  for (const id of ids) {
    if (known.has(seen(userId, id))) continue;
    const here = await getOfflineItem<SongScore>(rowKey(userId, bandId, id));
    if (!here || known.has(seen(userId, id))) continue;
    known.set(seen(userId, id), here);
    shown = true;
  }
  if (shown) tell();
  let found: Map<string, SongScore>;
  try {
    found = new Map((await fetchScores(ids)).map((s) => [s.songId, s]));
  } catch {
    return null;
  }
  let news = false;
  const renewed: Promise<boolean>[] = [];
  for (const id of ids) {
    const had = known.get(seen(userId, id));
    const read = found.get(id);
    const score = read ? sameAs(had, read) : null;
    if (score && had && had.path !== score.path && (await hasFile(userId, had))) {
      renewed.push(may() ? renew(userId, had, score) : Promise.resolve(false));
      continue;
    }
    if (had !== score) news = true;
    known.set(seen(userId, id), score);
    if (score) await setOfflineItem(rowKey(userId, bandId, id), score, kept);
    else if (had) await forget(userId, bandId, id);
  }
  if (news) tell();
  return (await Promise.all(renewed)).every(Boolean);
}

/** A corrected score takes the place of the one kept here, once its file is here. */
async function renew(userId: string | null | undefined, had: SongScore, score: SongScore): Promise<boolean> {
  const kept = stillKept(userId, score.bandId);
  try {
    await keepText(userId, score.path, await scoreText(userId, score.path), kept);
  } catch {
    return false;
  }
  if (!kept()) return false;
  const k = seen(userId, score.songId);
  // Meanwhile this device changed it, or a second look did the same.
  if (known.get(k)?.path !== had.path) return known.get(k)?.path === score.path;
  known.set(k, score);
  await setOfflineItem(rowKey(userId, score.bandId, score.songId), score, kept);
  // Read in Live now, the old one stays with its file until the next look (keepScores).
  if (!readNow(score.songId)) await dropFiles(userId, score.bandId, score.songId, score.path);
  tell();
  return true;
}

/** A song's score as this session knows it. */
export const heldScore = (userId: string | null | undefined, songId: string): SongScore | null => known.get(seen(userId, songId)) ?? null;

/** Digital scores and the pages on paper (lib/pages/store.ts): what is counted, and what goes, together. */
const isScoreKey = (k: string) => /:score(?:_file|_pages|_page)?:/.test(k);

/** Bytes this device keeps for the scores (Offline & live, "Space used"). */
export async function scoresSpace(userId: string): Promise<number> {
  let bytes = 0;
  for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isScoreKey)) {
    const v = await getOfflineItem<unknown>(k);
    if (v != null) bytes += v instanceof ArrayBuffer ? v.byteLength : new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v)).length;
  }
  return bytes;
}

/** The copies kept on this device go, all of them. */
export async function dropScores(userId: string): Promise<void> {
  drops.set(`${userId}:*`, (drops.get(`${userId}:*`) ?? 0) + 1);
  for (const k of (await listOfflineKeys(`bw:${userId}:`)).filter(isScoreKey)) await removeOfflineItem(k);
  noteRoomMade();
}

/** Those of these bands, left: a download still on its way keeps nothing either. */
export async function dropScoresOf(userId: string, bands: readonly string[]): Promise<void> {
  for (const b of bands) {
    drops.set(`${userId}:${b}`, (drops.get(`${userId}:${b}`) ?? 0) + 1);
    for (const k of (await listOfflineKeys(getCacheKey(userId, b, ''))).filter(isScoreKey)) await removeOfflineItem(k);
  }
  noteRoomMade();
}

/** The song has no score any more: its copies go. */
async function forget(userId: string | null | undefined, bandId: string, songId: string) {
  await removeOfflineItem(rowKey(userId, bandId, songId));
  await dropFiles(userId, bandId, songId, null);
}

/** The song's files kept here, but the one in use. */
async function dropFiles(userId: string | null | undefined, bandId: string, songId: string, keep: string | null) {
  const keys = await listOfflineKeys(getCacheKey(userId, bandId, `score_file:${bandId}/${songId}/`));
  for (const k of keys) if (!keep || k !== fileKey(userId, keep)) await removeOfflineItem(k);
}

/** This device changed a song's score: everyone showing it sees it at once. */
export async function noteScore(userId: string | null | undefined, bandId: string, songId: string, score: SongScore | null, xml?: string): Promise<void> {
  known.set(seen(userId, songId), score);
  if (score) {
    if (xml) {
      texts.set(score.path, Promise.resolve(xml));
      await setOfflineItem(fileKey(userId, score.path), xml);
    }
    await setOfflineItem(rowKey(userId, bandId, songId), score);
    await dropFiles(userId, bandId, songId, score.path);
  } else await forget(userId, bandId, songId);
  tell();
}

export const scoresOn = async (bandId: string): Promise<boolean> => resolveFlag('digital_scores', await fetchBandFlags(bandId));

const NONE: ReadonlyMap<string, SongScore> = new Map();

/**
 * The digital scores of these songs. Empty while `digital_scores` is off for the band.
 * The song being read in Live keeps the one it has, or none, until it is left (readNow.ts).
 */
export function useSongScores(bandId: string | null | undefined, songIds: (string | null | undefined)[]): ReadonlyMap<string, SongScore> {
  const userId = useOptionalAuth()?.user?.id;
  const on = useBandFlag(bandId, 'digital_scores');
  const [version, setVersion] = useState(0);
  const key = songIds.filter(Boolean).join(',');
  useEffect(() => {
    if (!on) return;
    const l = () => setVersion((v) => v + 1);
    listeners.add(l);
    const off = onReadChange(l);
    return () => {
      listeners.delete(l);
      off();
    };
  }, [on]);
  useEffect(() => {
    if (!on || !bandId || !key) return;
    const read = () => void loadScores(userId, bandId, key.split(','));
    read();
    // A part given or corrected while the app was in the background shows when it comes back.
    const back = () => document.visibilityState === 'visible' && read();
    window.addEventListener('online', read);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('online', read);
      document.removeEventListener('visibilitychange', back);
    };
  }, [on, bandId, userId, key]);
  /** What each song was given last. */
  const given = useRef(new Map<string, SongScore | null | undefined>());
  const last = useRef(NONE);
  return useMemo(() => {
    if (!on || !key) return NONE;
    const ids = key.split(',');
    // Not known yet (undefined) isn't none (null): the first answer shows, unless it comes late.
    const held = (id: string) => given.current.has(id) && (given.current.get(id) === undefined ? readAWhile(id) : readNow(id));
    given.current = new Map(ids.map((id) => [id, held(id) ? given.current.get(id) : known.get(seen(userId, id))]));
    const out = new Map([...given.current].flatMap(([id, s]) => (s ? [[id, s] as const] : [])));
    // The same ones: the same answer, and nothing that shows them is drawn again.
    if (out.size === last.current.size && [...out].every(([id, s]) => last.current.get(id) === s)) return last.current;
    return (last.current = out.size ? out : NONE);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version: `known` changed
  }, [on, key, userId, version]);
}

export const useSongScore = (bandId: string | null | undefined, songId: string | null | undefined): SongScore | null =>
  useSongScores(bandId, [songId]).get(songId ?? '') ?? null;

// ── The files ──

/** Path → its text, read this session. */
const texts = new Map<string, Promise<string>>();
onDeviceAccountLeaves(() => {
  texts.clear();
});

/** A file still not here after this long is given up, though the server answers. */
const FILE_WAIT_MS = 60_000;

/** The file from the band's bucket. A Wi-Fi with no internet behind it never answers: given up like a read (readDeadline.ts). */
async function download(path: string): Promise<Blob | null> {
  return patiently((signal) => supabase.storage.from(SCORE_BUCKET).download(path, {}, { signal }).then(({ data, error }) => (error ? null : data)));
}

let givenUp = 0;
/** How many files were given up on a line that stalls: one more meanwhile, and the next ones would wait as long for nothing. */
export const lineStalls = (): number => givenUp;

/** Asks for a file, and gives it up as a read is: over at once with no signal, and when the server can't be reached. */
export async function patiently<T>(ask: (signal: AbortSignal) => Promise<T | null>, wait = FILE_WAIT_MS): Promise<T | null> {
  // No signal: over at once. Asked all the same: when the server answers, `online` has it read again.
  if (!getIsNetworkOnline()) {
    void serverReachable();
    return null;
  }
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  const until = Date.now() + wait;
  const unreachable = new Promise<null>((resolve) => {
    const check = () =>
      void serverReachable().then((ok) => {
        if (over) return;
        if (ok && Date.now() < until) timer = setTimeout(check, Math.min(READ_SLOW_MS * 2, until - Date.now()));
        else {
          givenUp++;
          resolve(null);
        }
      });
    timer = setTimeout(check, READ_SLOW_MS * patience());
  });
  try {
    return await Promise.race([ask(ctrl.signal), unreachable]);
  } finally {
    over = true;
    clearTimeout(timer);
    ctrl.abort();
  }
}

async function readFile(userId: string | null | undefined, path: string): Promise<string> {
  const keeping = stillKept(userId, path.split('/')[0]);
  const key = fileKey(userId, path);
  const kept = await getOfflineItem<string>(key);
  if (typeof kept === 'string' && kept) return kept;
  const data = await download(path);
  if (!data) throw new Error('offline');
  const xml = await musicXmlText(new Uint8Array(await data.arrayBuffer()));
  // A venue's Wi-Fi sign-in page answers for the file: never kept as the score.
  if (!/<score-(partwise|timewise)\b/.test(xml)) throw new Error('offline');
  await setOfflineItem(key, xml, keeping);
  return xml;
}

/** Read this session, but its copy went ("Delete all"): kept again. */
async function keepText(userId: string | null | undefined, path: string, xml: string, keeping: () => boolean) {
  const key = fileKey(userId, path);
  if (!(await getOfflineItem<string>(key))) await setOfflineItem(key, xml, keeping);
}

/** A score's MusicXML. Throws 'offline' (no copy, no signal), 'not-musicxml', 'too-large'. */
export function scoreText(userId: string | null | undefined, path: string): Promise<string> {
  const had = texts.get(path);
  if (had) {
    const keeping = stillKept(userId, path.split('/')[0]);
    void had.then((xml) => keepText(userId, path, xml, keeping)).catch(() => undefined);
    return had;
  }
  const p = readFile(userId, path);
  texts.set(path, p);
  // One failure is not kept: the next look tries again.
  p.catch(() => texts.delete(path));
  return p;
}

/**
 * The scores of a setlist on this device, before the gig (the live pack).
 * True when every song that has one has its file here too. `may`: asked right
 * before each file comes down (no yes to downloads, mobile data); the ones
 * already here count either way.
 */
export async function keepScores(userId: string, bandId: string, songIds: string[], may: () => boolean = () => true): Promise<boolean> {
  if (!(await scoresOn(bandId))) return true;
  const kept = stillKept(userId, bandId);
  // Not answered, or a corrected one that did not come: the others are looked at all the same.
  let all = await loadScores(userId, bandId, songIds, may);
  const prefix = getCacheKey(userId, bandId, `score_file:${bandId}/`);
  const files = await listOfflineKeys(prefix);
  const here = new Set(files);
  for (const id of new Set(songIds)) {
    const score = heldScore(userId, id);
    if (!score) continue;
    const key = fileKey(userId, score.path);
    // On the web what draws it comes down only when needed (shellWorker isOnDemandChunk): now, for a venue with no signal.
    if (!(await keepEngraver())) all = false;
    if (!here.has(key)) {
      if (!may() || !kept()) {
        all = false;
        continue;
      }
      const from = Date.now();
      try {
        await readFile(userId, score.path);
        if (!(await getOfflineItem<string>(key))) all = false;
      } catch {
        // A line that stalls: the next ones would too, and the setlist waits for them.
        if (Date.now() - from >= FILE_WAIT_MS / 2) return false;
        all = false;
        continue;
      }
    }
    // The song's older files.
    if (!readNow(id)) for (const k of files) if (k !== key && k.startsWith(`${prefix}${id}/`)) await removeOfflineItem(k);
  }
  return all && kept();
}

/** Tests: a new session. */
export const resetScores = () => {
  known.clear();
  texts.clear();
};
