/**
 * "Ready for tonight" (Offline & live): the gigs and rehearsals of the next 7 days, and whether
 * their Live opens with no signal on this device: the songs with my notes and files, and, for who
 * leads the stage, the recordings to play.
 */
import { itemOnNight, type OnNight } from '@/lib/oneNight';
import { noteSavedAudio } from '../savedAudioBands';
import { bandChartFile, estimatePackBytes, isPackReady, linkedScores, packFileList, LIVE_PACK_WINDOW_DAYS, packAutoFor, packRowFromItem, songFromRow, upcomingOccurrences, type LivePackItem } from '@/lib/livePack';
import { chooseThisEvent, packAllowed, readChoice } from '@/lib/livePackConsent';
import { packFilesAvailable, remoteFileSize } from '@/lib/livePackFiles';
import { fetchPersonal, fetchSetlistRows, readPack, refreshPack } from '@/lib/livePackStore';
import { loadPapers, pagesMissing } from '@/lib/pages/store';
import { packIsBehind } from './keptLiveSetlist';
import { beforeCutoff } from './cutoff';
import { getIsNetworkOnline } from './networkState';
import { keptSetlist, readRepertoire } from './repertoire';
import { inPrefetchWindow, localToday } from '@/lib/audioPrefetch';
import { endsAfterMidnightNow, type UpcomingRow } from '@/lib/upcomingList';
import { cachedAudio, downloadAudio } from '@/lib/regiaAudio';

export interface NearbyItem extends LivePackItem {
  is_recurring?: boolean;
  recurrence_rule?: unknown;
  stageManagerUserId?: string;
  memberUserIds?: string[];
  bookedUserIds?: string[];
  onNight?: Record<string, OnNight>;
}
export interface NearbyDate {
  eventId: string;
  bandId: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  setlistId?: string;
  /** Who leads the stage plays the recordings: they count for this person. */
  plays: boolean;
  row: Record<string, unknown>;
}
export interface Readiness {
  state: 'ready' | 'ready_songs' | 'songs' | 'files' | 'recordings' | 'no_setlist' | 'empty';
  /** The recordings not on this device. */
  missing: string[];
  /** Scores that are links to another site: they open only online, whatever is downloaded. */
  links?: number;
}

/** The band gigs that are on and the rehearsals from today (last night's still on past midnight too) to 7 days ahead, that I didn't decline. */
export function nearbyDates(events: readonly NearbyItem[], userId: string, isAdminOf: (bandId?: string) => boolean, now = new Date()): NearbyDate[] {
  const today = localToday(now);
  const out = new Map<string, NearbyDate>();
  for (const e of upcomingOccurrences([...events], now).map((on) => itemOnNight(on))) {
    const date = (e.date || '').slice(0, 10);
    if (!e.eventId || !e.band_id || e.eventId.startsWith('offline_')) continue;
    if (!packAutoFor(e) || !(inPrefetchWindow(date, today, LIVE_PACK_WINDOW_DAYS) || endsAfterMidnightNow(e as UpcomingRow, now))) continue;
    if (e.memberUserIds?.includes(userId) && e.bookedUserIds && !e.bookedUserIds.includes(userId)) continue;
    if (out.has(e.eventId)) continue;
    out.set(e.eventId, {
      eventId: e.eventId,
      bandId: e.band_id,
      title: e.title ?? '',
      date,
      setlistId: e.setlistId || undefined,
      plays: isAdminOf(e.band_id) || e.stageManagerUserId === userId,
      row: { ...packRowFromItem(e), event_date: date },
    });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Nothing to download: ready, or no songs to have ready. `ready_songs`: my own files stay online in a browser. */
export const nothingMissing = (r: Readiness): boolean => ['ready', 'ready_songs', 'no_setlist', 'empty'].includes(r.state);

/** Setlists the server said have no songs, and when, while the app is open. */
const knownEmpty = new Map<string, number>();
const EMPTY_FOR_MS = 60_000;
const isEmptySetlist = async (d: NearbyDate, userId: string): Promise<boolean> => {
  const repertoire = await readRepertoire(userId, d.bandId);
  const songs = keptSetlist(repertoire, d.setlistId!)?.songs?.length;
  // The copy may be hours old: with a signal the server says it, songs may have been put in since.
  if (songs === 0 && getIsNetworkOnline() && Date.now() - (knownEmpty.get(d.setlistId!) ?? 0) > EMPTY_FOR_MS) {
    const { rows } = await fetchSetlistRows(d.setlistId!).catch(() => ({ rows: null }));
    if (rows?.length === 0) knownEmpty.set(d.setlistId!, Date.now());
    return !rows?.length;
  }
  // The newer of the two: songs put in since are in the repertoire read after.
  return songs === 0 || ((knownEmpty.get(d.setlistId!) ?? 0) > (songs ? repertoire!.savedAt : 0));
};

export async function readinessOf(d: NearbyDate, userId: string): Promise<Readiness> {
  if (!d.setlistId) return { state: 'no_setlist', missing: [] };
  const pack = await readPack(userId, d.bandId, d.eventId).catch(() => null);
  if (!pack || pack.setlistId !== d.setlistId || pack.songs.length === 0) return { state: (await isEmptySetlist(d, userId)) ? 'empty' : 'songs', missing: [] };
  // The setlist changed since it was downloaded: the songs may be here, my notes and files on the new ones aren't.
  if (await packIsBehind(pack, userId, d.bandId)) return { state: 'songs', missing: [] };
  const refs = d.plays ? [...new Set(pack.songs.map((s) => s.audio).filter((r): r is string => !!r))] : [];
  const have = refs.length > 0 ? await cachedAudio(refs) : new Set<string>();
  void noteSavedAudio(have, d.bandId);
  const missing = refs.filter((r) => !have.has(r));
  if (!isPackReady(pack)) return { state: 'files', missing };
  if (missing.length > 0) return { state: 'recordings', missing };
  const links = linkedScores(pack.songs);
  return { state: !packFilesAvailable() && Object.values(pack.personal).some((p) => p.files.length > 0) ? 'ready_songs' : 'ready', missing, ...(links ? { links } : {}) };
}

/** How long the sizes are asked for before saying what is known. */
const SIZE_WAIT_MS = 6000;

/** How much "Download what's missing" would bring down. `unknown`: files that don't say their size. */
export async function missingSize(dates: readonly NearbyDate[], userId: string): Promise<{ bytes: number; unknown: number }> {
  let bytes = 0;
  let unknown = 0;
  /** What to ask the size of: recordings and files, each once, whatever dates want it. */
  const ask = new Set<string>();
  const until = Date.now() + SIZE_WAIT_MS;
  const inTime = async <R>(read: Promise<R>): Promise<R | null> => {
    const out = await beforeCutoff(read.catch(() => null), until);
    return out.done ? out.value : null;
  };
  await Promise.all(dates.map(async (d) => {
    const now = await readinessOf(d, userId);
    for (const ref of now.missing) ask.add(ref);
    if ((now.state !== 'songs' && now.state !== 'files') || !d.setlistId) return;
    const got = await inTime(fetchSetlistRows(d.setlistId));
    if (!got?.rows) return void unknown++;
    const songs = got.rows.map((r) => songFromRow(r, ''));
    bytes += estimatePackBytes(songs);
    const refs = d.plays ? [...new Set(songs.map((s) => s.audio).filter((r): r is string => !!r))] : [];
    const have = refs.length > 0 ? await cachedAudio(refs) : new Set<string>();
    refs.filter((r) => !have.has(r)).forEach((r) => ask.add(r));
    const scores = songs.flatMap((s) => (s.songId ? [{ songId: s.songId, chart: s.score }] : []));
    await inTime(loadPapers(userId, scores.flatMap((s) => (s.chart ? [s.chart] : []))));
    for (const ref of await pagesMissing(userId, scores)) ask.add(ref);
    if (!packFilesAvailable()) return;
    const here = new Set(packFileList(await readPack(userId, d.bandId, d.eventId).catch(() => null)).filter((f) => f.local).map((f) => f.ref));
    const personal = await inTime(fetchPersonal(userId, [...new Set(songs.map((s) => s.songId).filter((x): x is string => !!x))]));
    if (!personal) unknown++;
    for (const f of Object.values(personal ?? {}).flatMap((p) => p.files)) if (!here.has(f.ref)) ask.add(f.ref);
    for (const s of songs) if (s.songId && s.chartRef && !here.has(bandChartFile(s.songId, s.chartRef).ref)) ask.add(s.chartRef);
  }));
  await Promise.all([...ask].map(async (ref) => {
    const size = await inTime(remoteFileSize(ref));
    if (size === null) unknown++;
    else bytes += size;
  }));
  return { bytes, unknown };
}

/** Downloads what one date misses. False: something didn't come down. */
export async function downloadDate(d: NearbyDate, userId: string, unknownTitle: string): Promise<boolean> {
  let now = await readinessOf(d, userId);
  if (now.state === 'songs' || now.state === 'files') {
    // The tap is this person's yes for this date.
    if (!packAllowed(readChoice(userId), d.eventId)) chooseThisEvent(userId, d.eventId);
    await refreshPack({ userId, event: d.row, occurrenceDate: d.date, unknownTitle, withFiles: true }).catch(() => null);
    now = await readinessOf(d, userId);
    if (now.state === 'songs' && d.setlistId) {
      const { rows } = await fetchSetlistRows(d.setlistId).catch(() => ({ rows: null }));
      if (rows?.length === 0) knownEmpty.set(d.setlistId, Date.now());
    }
  }
  // One at a time, as the phone does by itself.
  for (const ref of now.missing) await downloadAudio(ref, undefined, d.bandId).catch(() => null);
  return nothingMissing(await readinessOf(d, userId));
}
