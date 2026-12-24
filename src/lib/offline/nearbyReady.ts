/**
 * "Ready for tonight" (Offline & live): the gigs and rehearsals of the next 7 days, and whether
 * their Live opens with no signal on this device: the songs with my notes and files, and, for who
 * leads the stage, the recordings to play.
 */
import { isPackReady, LIVE_PACK_WINDOW_DAYS, packAutoFor, packRowFromItem, upcomingOccurrences, type LivePackItem } from '@/lib/livePack';
import { chooseThisEvent, packAllowed, readChoice } from '@/lib/livePackConsent';
import { readPack, refreshPack } from '@/lib/livePackStore';
import { inPrefetchWindow, localToday } from '@/lib/audioPrefetch';
import { cachedAudio, downloadAudio } from '@/lib/regiaAudio';

export interface NearbyItem extends LivePackItem {
  is_recurring?: boolean;
  recurrence_rule?: unknown;
  stageManagerUserId?: string;
  memberUserIds?: string[];
  bookedUserIds?: string[];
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
  state: 'ready' | 'songs' | 'files' | 'recordings' | 'no_setlist';
  /** The recordings not on this device. */
  missing: string[];
}

/** The band gigs that are on and the rehearsals from today to 7 days ahead, that I didn't decline. */
export function nearbyDates(events: readonly NearbyItem[], userId: string, isAdminOf: (bandId?: string) => boolean, now = new Date()): NearbyDate[] {
  const today = localToday(now);
  const out = new Map<string, NearbyDate>();
  for (const e of upcomingOccurrences([...events], now)) {
    const date = (e.date || '').slice(0, 10);
    if (!e.eventId || !e.band_id || e.eventId.startsWith('offline_')) continue;
    if (!packAutoFor(e) || !inPrefetchWindow(date, today, LIVE_PACK_WINDOW_DAYS)) continue;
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

export async function readinessOf(d: NearbyDate, userId: string): Promise<Readiness> {
  if (!d.setlistId) return { state: 'no_setlist', missing: [] };
  const pack = await readPack(userId, d.bandId, d.eventId).catch(() => null);
  if (!pack || pack.setlistId !== d.setlistId || pack.songs.length === 0) return { state: 'songs', missing: [] };
  const refs = d.plays ? [...new Set(pack.songs.map((s) => s.audio).filter((r): r is string => !!r))] : [];
  const have = refs.length > 0 ? await cachedAudio(refs) : new Set<string>();
  const missing = refs.filter((r) => !have.has(r));
  if (!isPackReady(pack)) return { state: 'files', missing };
  return missing.length > 0 ? { state: 'recordings', missing } : { state: 'ready', missing };
}

/** Downloads what one date misses. False: something didn't come down. */
export async function downloadDate(d: NearbyDate, userId: string, unknownTitle: string): Promise<boolean> {
  let now = await readinessOf(d, userId);
  if (now.state === 'songs' || now.state === 'files') {
    // The tap is this person's yes for this date.
    if (!packAllowed(readChoice(userId), d.eventId)) chooseThisEvent(userId, d.eventId);
    await refreshPack({ userId, event: d.row, occurrenceDate: d.date, unknownTitle, withFiles: true }).catch(() => null);
    now = await readinessOf(d, userId);
  }
  // One at a time, as the phone does by itself.
  for (const ref of now.missing) await downloadAudio(ref).catch(() => null);
  return ['ready', 'no_setlist'].includes((await readinessOf(d, userId)).state);
}
