/**
 * The pages of a song on this device (336): the row that says which they are,
 * and their files, read from the device first so they open at a venue with no
 * signal.
 *
 * - Asked by the first file (songs.chart_url), not by the song: a song in My
 *   songs that plays the band's own file finds the band's pages.
 * - A file never changes at its path, so the copy kept is always the right one.
 * - Kept beside the digital scores: "Space used", "Delete all" and a band left
 *   count and clear both (score/store.ts).
 * - Without 336 (app_flags `song_pages`) nothing is asked: a score's pages are
 *   its file's.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { isFlagOn, useFlag } from '@/lib/appFlags';
import { useOptionalAuth } from '@/lib/AuthContext';
import { onStageNow } from '@/lib/onStage';
import { SETTLES_MS } from '@/lib/readNow';
import { beforeCutoff } from '@/lib/offline/cutoff';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { getCacheKey, getOfflineItem, getOfflineItemStrict, listOfflineKeys, removeOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { isOwnFile } from '@/lib/livePack';
import { packFilesAvailable, remoteFileSize } from '@/lib/livePackFiles';
import { noteRoomMade, roomsMade } from '@/lib/deviceRoom';
import { retryWait } from '@/lib/retryWait';
import { resolveSongFileUrl } from '@/lib/services/songFiles';
import { patiently, scoresKeptSince } from '@/lib/score/store';
import { bytesOf } from './draw';
import { paperFromRow, type SongPaper } from './paper';

export const PAGES_BUCKET = 'song-pages';
export const pageRef = (path: string) => `sb://${PAGES_BUCKET}/${path}`;

const COLUMNS = 'song_id, band_id, chart_ref, files, pages, starts, updated_at';
/**
 * Over this a score is large: one only looked at isn't kept, so that looking through many doesn't fill the device, and
 * a gig's comes down in a browser only with the yes to downloads (keepPages).
 */
export const LARGE_SCORE_BYTES = 5 * 1024 * 1024;
/** 20 MB on a slow phone line; given up earlier when the server can't be reached. */
const FILE_WAIT_MS = 180_000;

/** The band a stored file is of: "sb://song-files/<band>/…", or an older link to the same storage. */
export const bandOfRef = (ref: string): string | null =>
  /^sb:\/\/[\w-]+\/([^/]+)\//.exec(ref)?.[1] ?? /\/storage\/v1\/object\/(?:public\/|sign\/|authenticated\/)?[\w-]+\/([^/]+)\//.exec(ref)?.[1] ?? null;

const rowKey = (userId: string | null | undefined, ref: string) => getCacheKey(userId, bandOfRef(ref), `score_pages:${ref}`);
/** A signed link's token is another one each time: not part of the name. */
const fileKey = (userId: string | null | undefined, ref: string) => getCacheKey(userId, bandOfRef(ref), `score_page:${ref.split('?')[0]}`);
const keepsSince = (userId: string | null | undefined, ref: string) => scoresKeptSince(userId ?? '', bandOfRef(ref) ?? undefined);

// ── Which pages ──

/** person|file → what is known of its pages this session. `at`: when the server last said so (0: the device's own copy). */
const known = new Map<string, { papers: SongPaper[]; at: number }>();
const seen = (userId: string | null | undefined, ref: string) => `${userId ?? ''}|${ref}`;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** File references are long: this many in one address. */
const CHUNK = 15;

/** What this device knows of the pages of these files, read once a session. */
async function readKept(userId: string | null | undefined, refs: readonly string[]): Promise<void> {
  let shown = false;
  for (const ref of refs) {
    if (known.has(seen(userId, ref))) continue;
    const here = await getOfflineItem<SongPaper[]>(rowKey(userId, ref));
    if (!Array.isArray(here) || known.has(seen(userId, ref))) continue;
    known.set(seen(userId, ref), { papers: here, at: 0 });
    shown = true;
  }
  if (shown) tell();
}

/**
 * Reads the pages made on these files: the device's own first, then the
 * server's. True when the server answered.
 */
export async function loadPapers(userId: string | null | undefined, refs: readonly string[]): Promise<boolean> {
  const all = [...new Set(refs)];
  if (!all.length || !isFlagOn('song_pages')) return true;
  await readKept(userId, all);
  const found = new Map<string, SongPaper[]>(all.map((r) => [r, []]));
  const from = Date.now();
  try {
    for (let i = 0; i < all.length; i += CHUNK) {
      const { data, error } = await supabase.from('song_pages').select(COLUMNS).in('chart_ref', all.slice(i, i + CHUNK));
      if (error) throw error;
      for (const r of (data ?? []) as Record<string, unknown>[]) {
        const p = paperFromRow(r);
        found.get(p.chartRef)?.push(p);
      }
    }
  } catch {
    return false;
  }
  let news = false;
  for (const [ref, read] of found) {
    const had = known.get(seen(userId, ref));
    // Saved here while this was on its way: that is the newer one.
    if ((had?.at ?? 0) > from) continue;
    // The same as before stays the same object: nobody showing it draws it again.
    const papers = had && JSON.stringify(had.papers) === JSON.stringify(read) ? had.papers : read;
    if (had?.papers !== papers) news = true;
    known.set(seen(userId, ref), { papers, at: from });
    if (papers.length) await setOfflineItem(rowKey(userId, ref), papers, keepsSince(userId, ref));
    else await removeOfflineItem(rowKey(userId, ref));
  }
  if (news) tell();
  return true;
}

const pickFor = (papers: readonly SongPaper[] | undefined, songId: string | null | undefined): SongPaper | null => papers?.find((p) => p.songId === songId) ?? papers?.[0] ?? null;

/** The song's own pages as known now, else those of the band whose file it plays. */
export const heldPaper = (userId: string | null | undefined, ref: string, songId?: string | null): SongPaper | null => pickFor(known.get(seen(userId, ref))?.papers, songId);

/** The song's pages just saved here (null: taken away): everyone showing them sees it at once. */
export async function notePaper(userId: string | null | undefined, ref: string, songId: string, paper: SongPaper | null): Promise<void> {
  const others = (known.get(seen(userId, ref))?.papers ?? []).filter((p) => p.songId !== songId);
  const papers = paper ? [paper, ...others] : others;
  known.set(seen(userId, ref), { papers, at: Date.now() });
  tell();
  if (papers.length) await setOfflineItem(rowKey(userId, ref), papers);
  else await removeOfflineItem(rowKey(userId, ref));
}

/** The pages being read in Live, one entry per view: they stay as they are, and so do their files, until the view goes. */
const reading = new Set<{ paper: SongPaper }>();
const filesRead = () => [...reading].flatMap((r) => r.paper.files.map((f) => pageRef(f.path)));

/**
 * `ready`: it is known whether there are any (the device's copy, or the server's answer; with no signal, none).
 * In Live the pages on the screen don't change while they are there: what is new shows the next time.
 */
export function useSongPaper(songId: string | null | undefined, ref: string | null | undefined): { paper: SongPaper | null; ready: boolean } {
  const userId = useOptionalAuth()?.user?.id;
  const on = useFlag('song_pages');
  const [, again] = useState(0);
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => {
    const l = () => again((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  useEffect(() => {
    if (!on || !ref) return;
    let live = true;
    const read = () => void loadPapers(userId, [ref]).finally(() => live && setAsked(ref));
    read();
    const settles = window.setTimeout(() => known.has(seen(userId, ref)) && setAsked(ref), SETTLES_MS);
    const back = () => document.visibilityState === 'visible' && read();
    window.addEventListener('online', read);
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      window.clearTimeout(settles);
      window.removeEventListener('online', read);
      document.removeEventListener('visibilitychange', back);
    };
  }, [on, ref, userId]);
  const shown = useRef<{ of: string; paper: SongPaper | null } | null>(null);
  const of = `${seen(userId, ref ?? '')}|${songId ?? ''}`;
  const now = on && ref ? heldPaper(userId, ref, songId) : null;
  if (!on || !ref || asked !== ref || !onStageNow()) shown.current = null;
  else if (shown.current?.of !== of) shown.current = { of, paper: now };
  const still = shown.current?.paper ?? null;
  useEffect(() => {
    if (!still) return;
    const mine = { paper: still };
    reading.add(mine);
    return () => void reading.delete(mine);
  }, [still]);
  if (!on || !ref) return { paper: null, ready: true };
  return { paper: shown.current ? still : now, ready: known.has(seen(userId, ref)) || asked === ref };
}

// ── The files ──

const TYPES: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const typeOf = (ref: string) => TYPES[/\.(\w+)(?:[?#]|$)/.exec(ref.split('/').pop() ?? '')?.[1].toLowerCase() ?? ''] ?? '';
/** A venue's Wi-Fi sign-in page answers for the file. */
const isPageOfSignIn = (type: string) => /^text\/html/i.test(type);

async function download(ref: string): Promise<Blob | null> {
  const stored = /^sb:\/\/(song-files|personal-files|band-files|song-pages)\/(.+)$/.exec(ref);
  const got = await patiently<Blob>(async (signal) => {
    if (stored) {
      const { data, error } = await supabase.storage.from(stored[1]).download(stored[2], {}, { signal });
      return error ? null : data;
    }
    const url = await resolveSongFileUrl(ref);
    if (!url) return null;
    const res = await fetch(url, { signal });
    return res.ok ? await res.blob() : null;
  }, FILE_WAIT_MS).catch(() => null);
  return got && got.size > 0 && !isPageOfSignIn(got.type) ? got : null;
}

/** The copy the phone's gig download keeps of the first file (livePackStore.ts). */
async function fromPack(userId: string | null | undefined, songId: string | null | undefined, ref: string): Promise<Blob | null> {
  if (!userId || !songId || !packFilesAvailable()) return null;
  try {
    const { bandChartFromPacks } = await import('@/lib/livePackStore');
    const kept = await bandChartFromPacks(userId, songId, ref);
    if (!kept?.local) return null;
    const [{ Filesystem }, { Capacitor }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/core')]);
    const { uri } = await Filesystem.getUri({ path: kept.local.path, directory: kept.local.directory as never });
    const res = await fetch(Capacitor.convertFileSrc(uri));
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

async function here(userId: string | null | undefined, ref: string): Promise<Blob | null> {
  const v = await getOfflineItem<unknown>(fileKey(userId, ref));
  return v instanceof ArrayBuffer && v.byteLength > 0 ? new Blob([v], { type: typeOf(ref) }) : null;
}

/** The copy kept here, asking nobody: for the views that don't draw the pages themselves. */
export const keptScore = here;

/** A file of the score: the device's copy first, else brought down and kept. null: no copy and no signal, or it is gone. */
export async function pageFile(userId: string | null | undefined, ref: string, songId?: string | null): Promise<Blob | null> {
  const kept = keepsSince(userId, ref);
  const copy = (await here(userId, ref)) ?? (await fromPack(userId, songId, ref));
  if (copy) return copy;
  const got = await download(ref);
  if (got && (got.size <= LARGE_SCORE_BYTES || ref.startsWith(pageRef('')))) await keep(userId, ref, got, kept).catch(() => false);
  return got;
}

async function keep(userId: string | null | undefined, ref: string, file: Blob, ok: () => boolean): Promise<boolean> {
  return setOfflineItem(fileKey(userId, ref), await bytesOf(file), ok);
}

type ScoreOf = { songId: string; chart: string | null | undefined };
/** The scores that are files of ours: a link to another site opens only online. */
const stored = (songs: readonly ScoreOf[]) => songs.flatMap((s) => (s.chart && isOwnFile(s.chart) ? [{ songId: s.songId, ref: s.chart }] : []));
/** A song's own file, which on a phone the pack keeps itself, straight to disk (livePackStore.ts bandCharts). */
const inPack = (ref: string) => packFilesAvailable() && ref.startsWith('sb://song-files/');
/** What is kept here of a score: its first file, but for one in the pack, and the pages added to it. */
const filesOf = (userId: string | null | undefined, songId: string, ref: string) => [
  ...(inPack(ref) ? [] : [ref]),
  ...(isFlagOn('song_pages') ? (heldPaper(userId, ref, songId)?.files ?? []) : []).map((f) => pageRef(f.path)),
];
/** The files on this device, by name: reading them to know would bring each into memory. */
const keptKeys = async (userId: string | null | undefined) => new Set((await listOfflineKeys(`bw:${userId || 'anonymous'}:`)).filter((k) => k.includes(':score_page:')));

/** The files of these songs' scores that should be on this device and aren't (but for those a phone's pack keeps itself). */
export async function pagesMissing(userId: string | null | undefined, songs: readonly ScoreOf[]): Promise<string[]> {
  const charts = stored(songs);
  if (!charts.length) return [];
  if (isFlagOn('song_pages')) await readKept(userId, charts.map((c) => c.ref));
  const files = [...new Set(charts.flatMap((c) => filesOf(userId, c.songId, c.ref)))];
  if (!files.length) return [];
  const here = await keptKeys(userId);
  return files.filter((f) => !here.has(fileKey(userId, f)));
}

/** How large the stored files say they are, this session. */
const sizes = new Map<string, number>();
async function sizeOf(ref: string): Promise<number | null> {
  const size = sizes.get(ref) ?? (await remoteFileSize(ref).catch(() => null));
  if (size !== null) sizes.set(ref, size);
  return size;
}
/** How long the sizes are asked for before saying what is known. */
const SIZE_WAIT_MS = 6000;

/** What would come down for the scores of these songs. `unknown`: files that don't say their size. */
export async function scoresToCome(userId: string, songs: readonly ScoreOf[]): Promise<{ bytes: number; unknown: number }> {
  const until = Date.now() + SIZE_WAIT_MS;
  const charts = stored(songs);
  await beforeCutoff(loadPapers(userId, charts.map((c) => c.ref)), until);
  const files = new Set(await pagesMissing(userId, songs));
  const ofPack = charts.filter((c) => inPack(c.ref));
  if (ofPack.length) {
    const { bandChartFromPacks } = await import('@/lib/livePackStore');
    for (const c of ofPack) if (!(await bandChartFromPacks(userId, c.songId, c.ref))?.local) files.add(c.ref);
  }
  const said = await Promise.all([...files].map((f) => beforeCutoff(sizeOf(f), until)));
  const weigh = said.map((s) => (s.done ? s.value : null));
  return { bytes: weigh.reduce<number>((n, s) => n + (s ?? 0), 0), unknown: weigh.filter((s) => s === null).length };
}

/**
 * A score that came down and found no room, or was given up on a slow line: when it is tried again (in memory, as the
 * pack's own files: livePackStore.ts). 20 MB at every look would be a phone's whole data plan.
 * `noRoom`: how often room had been made then (deviceRoom.ts): once there is more, it waits no longer.
 */
const retries = new Map<string, { at: number; tries: number; noRoom: number | null }>();
/** Asked for by hand: at once. */
export const resetScoreTries = () => retries.clear();
/** The line may be another one now (the signal is back, the app is opened): those given up on a slow one, at once. */
export const resetSlowScores = () => {
  for (const [k, r] of retries) if (r.noRoom === null) retries.delete(k);
};
if (typeof window !== 'undefined') window.addEventListener('online', resetSlowScores);

/**
 * The device is full: the scores of no gig kept here, nor of `now`, go. True when something went. Rejects, and nothing
 * goes, when it can't be told which are in use. No gig is saved meanwhile.
 */
async function makeRoom(userId: string, now: readonly { songId: string; ref: string }[]): Promise<boolean> {
  const { withPackSongs } = await import('@/lib/livePackStore');
  return withPackSongs(userId, async (songs) => {
    const keep = new Set(filesRead().map((f) => fileKey(userId, f)));
    for (const { ref } of [...now, ...stored(songs.map((s) => ({ songId: s.songId ?? '', chart: s.score })))]) {
      // Also with `song_pages` off: it may be on again before the gig.
      const papers = known.get(seen(userId, ref))?.papers ?? (await getOfflineItemStrict<SongPaper[]>(rowKey(userId, ref)));
      const added = Array.isArray(papers) ? papers.flatMap((p) => p.files.map((f) => pageRef(f.path))) : [];
      for (const f of [ref, ...added]) keep.add(fileKey(userId, f));
    }
    const spare = [...(await keptKeys(userId))].filter((k) => !keep.has(k));
    for (const k of spare) await removeOfflineItem(k);
    if (spare.length) noteRoomMade();
    return spare.length > 0;
  });
}

/**
 * The pages of a gig's songs on this device, before the gig (the live pack), as large as they are.
 * In a browser the first file too, which a phone keeps in the pack itself.
 * True when all are here. `may`: asked right before each file comes down. `large` false: nobody said yes to downloads,
 * so what is over 5 MB, or doesn't say its size, is left.
 */
export async function keepPages(userId: string, songs: readonly ScoreOf[], may: () => boolean = () => true, large = true): Promise<boolean> {
  const charts = stored(songs);
  if (!charts.length) return true;
  let all = await loadPapers(userId, charts.map((c) => c.ref));
  // On the web what draws a PDF comes down only when needed (shellWorker isOnDemandChunk): now.
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) await import('./pdf').then((m) => m.warmPdf()).catch(() => (all = false));
  const here = await keptKeys(userId);
  let roomMade = false;
  // One at a time: a 20 MB scan is in memory only until it is written.
  for (const { songId, ref } of charts) {
    const files = filesOf(userId, songId, ref);
    for (const f of files) {
      const key = fileKey(userId, f);
      if (here.has(key)) continue;
      const kept = keepsSince(userId, f);
      const last = retries.get(key);
      if (!may() || !kept() || (last && last.at > Date.now() && (last.noRoom === null || last.noRoom === roomsMade())) || !(large || ((await sizeOf(f)) ?? Infinity) <= LARGE_SCORE_BYTES)) {
        all = false;
        continue;
      }
      const got = await download(f);
      const write = () => keep(userId, f, got!, kept).catch(() => false);
      let done = !!got && (await write());
      if (got && !done && kept() && !roomMade) {
        roomMade = true;
        done = (await makeRoom(userId, charts).catch(() => false)) && (await write());
      }
      if (done) {
        here.add(key);
        retries.delete(key);
        continue;
      }
      all = false;
      // With no signal nothing came down: it is tried as soon as there is one.
      const tries = (last?.tries ?? 0) + 1;
      if (kept() && (got || getIsNetworkOnline())) retries.set(key, { at: Date.now() + retryWait(tries), tries, noRoom: got ? roomsMade() : null });
    }
    await dropLeft(userId, songId, files.filter((f) => f.startsWith(pageRef(''))));
  }
  return all;
}

/** The song's added files kept here that it has no more. */
async function dropLeft(userId: string | null | undefined, songId: string, files: readonly string[]) {
  const band = files.length ? bandOfRef(files[0]) : null;
  if (!band) return;
  const mine = new Set([...files, ...filesRead()].map((f) => fileKey(userId, f)));
  for (const k of await listOfflineKeys(getCacheKey(userId, band, `score_page:${pageRef(`${band}/${songId}/`)}`))) if (!mine.has(k)) await removeOfflineItem(k);
}

/** A file just sent up from here: it is on this device already. */
export const keepSent = async (userId: string | null | undefined, path: string, file: Blob): Promise<void> => {
  await setOfflineItem(fileKey(userId, pageRef(path)), await bytesOf(file)).catch(() => false);
};

/** Tests: a new session. */
export const resetPages = () => known.clear();
