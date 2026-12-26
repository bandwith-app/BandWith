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
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { isFlagOn, useFlag } from '@/lib/appFlags';
import { useOptionalAuth } from '@/lib/AuthContext';
import { getCacheKey, getOfflineItem, listOfflineKeys, removeOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { packFilesAvailable } from '@/lib/livePackFiles';
import { resolveSongFileUrl } from '@/lib/services/songFiles';
import { patiently, scoresKeptSince } from '@/lib/score/store';
import { bytesOf } from './draw';
import { paperFromRow, type SongPaper } from './paper';

export const PAGES_BUCKET = 'song-pages';
export const pageRef = (path: string) => `sb://${PAGES_BUCKET}/${path}`;

const COLUMNS = 'song_id, band_id, chart_ref, files, pages, starts, updated_at';
/** A browser keeps no larger file by itself: one page can be a whole book. */
export const KEPT_BYTES = 5 * 1024 * 1024;
/** 20 MB on a slow phone line; given up earlier when the server can't be reached. */
const FILE_WAIT_MS = 180_000;
/** Said instead of the bytes of one larger: not brought down again to find out. */
const BIG = 'big';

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

/**
 * Reads the pages made on these files: the device's own first, then the
 * server's. True when the server answered.
 */
export async function loadPapers(userId: string | null | undefined, refs: readonly string[]): Promise<boolean> {
  const all = [...new Set(refs)];
  if (!all.length || !isFlagOn('song_pages')) return true;
  let shown = false;
  for (const ref of all) {
    if (known.has(seen(userId, ref))) continue;
    const here = await getOfflineItem<SongPaper[]>(rowKey(userId, ref));
    if (!Array.isArray(here) || known.has(seen(userId, ref))) continue;
    known.set(seen(userId, ref), { papers: here, at: 0 });
    shown = true;
  }
  if (shown) tell();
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
  for (const [ref, papers] of found) {
    // Saved here while this was on its way: that is the newer one.
    if ((known.get(seen(userId, ref))?.at ?? 0) > from) continue;
    known.set(seen(userId, ref), { papers, at: from });
    if (papers.length) await setOfflineItem(rowKey(userId, ref), papers, keepsSince(userId, ref));
    else await removeOfflineItem(rowKey(userId, ref));
  }
  tell();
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

/** `ready`: it is known whether there are any (the device's copy, or the server's answer; with no signal, none). */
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
    const back = () => document.visibilityState === 'visible' && read();
    window.addEventListener('online', read);
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      window.removeEventListener('online', read);
      document.removeEventListener('visibilitychange', back);
    };
  }, [on, ref, userId]);
  if (!on || !ref) return { paper: null, ready: true };
  return { paper: heldPaper(userId, ref, songId), ready: known.has(seen(userId, ref)) || asked === ref };
}

// ── The files ──

const typeOf = (ref: string) => (/\.pdf(?:[?#]|$)/i.test(ref) ? 'application/pdf' : '');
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

/** A file of the score: the device's copy first, else brought down and kept. null: no copy and no signal, or it is gone. */
export async function pageFile(userId: string | null | undefined, ref: string, songId?: string | null): Promise<Blob | null> {
  const kept = keepsSince(userId, ref);
  const copy = (await here(userId, ref)) ?? (await fromPack(userId, songId, ref));
  if (copy) return copy;
  const got = await download(ref);
  if (got) await keep(userId, ref, got, kept).catch(() => false);
  return got;
}

async function keep(userId: string | null | undefined, ref: string, file: Blob, ok: () => boolean): Promise<boolean> {
  if (file.size > KEPT_BYTES && !ref.startsWith(pageRef(''))) return setOfflineItem(fileKey(userId, ref), BIG, ok);
  return setOfflineItem(fileKey(userId, ref), await bytesOf(file), ok);
}

/**
 * The pages of a gig's songs on this device, before the gig (the live pack).
 * In a browser the first file too, which a phone keeps in the pack itself.
 * True when all are here. `may`: asked right before each file comes down.
 */
export async function keepPages(userId: string, songs: readonly { songId: string; chart: string | null | undefined }[], may: () => boolean = () => true): Promise<boolean> {
  const charts = songs.flatMap((s) => (s.chart && (s.chart.startsWith('sb://') || bandOfRef(s.chart)) ? [{ songId: s.songId, ref: s.chart }] : []));
  if (!charts.length) return true;
  let all = await loadPapers(userId, charts.map((c) => c.ref));
  // On the web what draws a PDF comes down only when needed (shellWorker isOnDemandChunk): now.
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) await import('./pdf').then((m) => m.warmPdf()).catch(() => (all = false));
  for (const { songId, ref } of charts) {
    const files = (heldPaper(userId, ref, songId)?.files ?? []).map((f) => pageRef(f.path));
    for (const f of packFilesAvailable() ? files : [ref, ...files]) {
      const kept = keepsSince(userId, f);
      const had = await getOfflineItem<unknown>(fileKey(userId, f));
      if (had === BIG || (had instanceof ArrayBuffer && had.byteLength > 0)) continue;
      if (!may() || !kept()) {
        all = false;
        continue;
      }
      const got = await download(f);
      if (!got || !(await keep(userId, f, got, kept).catch(() => false))) all = false;
    }
    await dropLeft(userId, songId, files);
  }
  return all;
}

/** The song's added files kept here that it has no more. */
async function dropLeft(userId: string | null | undefined, songId: string, files: readonly string[]) {
  const band = files.length ? bandOfRef(files[0]) : null;
  if (!band) return;
  const mine = new Set(files.map((f) => fileKey(userId, f)));
  for (const k of await listOfflineKeys(getCacheKey(userId, band, `score_page:${pageRef(`${band}/${songId}/`)}`))) if (!mine.has(k)) await removeOfflineItem(k);
}

/** A file just sent up from here: it is on this device already. */
export const keepSent = async (userId: string | null | undefined, path: string, file: Blob): Promise<void> => {
  await setOfflineItem(fileKey(userId, pageRef(path)), await bytesOf(file)).catch(() => false);
};

/** Tests: a new session. */
export const resetPages = () => known.clear();
