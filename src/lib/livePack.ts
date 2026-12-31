/**
 * The "live pack" (plan docs/plans/live-offline-and-tempo.md §3.1): one
 * event's setlist with everything live mode (gig Stage, rehearsal Live mode)
 * needs with no signal, kept on the device. Pure rules here; storage,
 * download and clean-up in livePackStore.ts.
 *
 * In the pack: the event's basics, the setlist order and sets, per song its
 * lyrics, chord chart, key, BPM and the live fields of the other parts
 * (time signature, count-in, pickup, backing track, line timing, voice parts),
 * the user's OWN personal notes and files, a rehearsal's band notes, the
 * stage key and a version.
 * Never in it: fees, deposits, contracts, quotes, the client, other members'
 * personal notes.
 */
import { bar1For } from './trackBar1';
import { keyLabel, type SongChart } from './ireal';
import { openMarks, type BandMarks } from './songPage/bandMarks';
import type { PersonalNote } from './personalNotes';
import type { RehearsalNote } from './rehearsalNotes';
import { nextNight, type NightRow } from './nextNight';
import { occurrenceOn } from './recurrenceSkips';
import { endsAfterMidnightNow } from './upcomingList';
import { sha256Hex } from './sha256';
import { playedKeyOf, setShift } from './songPage/setKeys';

/** Gigs and rehearsals this many days ahead come down by themselves (owner, 11-21). */
export const LIVE_PACK_WINDOW_DAYS = 7;
/** A pack goes this long after its event ends. */
export const LIVE_PACK_KEEP_AFTER_MS = 24 * 60 * 60 * 1000;

// ── songs ─────────────────────────────────────────────────────────────────

/**
 * Song fields added by the tempo (B, D) and voices (C) parts. Optional: the
 * columns come from those parts' migrations, and old packs don't have them.
 */
// Types, not interfaces: they fit index-signature types (GigSetlistSong).
export type LiveSongExtras = {
  /** songs.time_signature, e.g. '4/4', '6/8'. */
  timeSignature?: string;
  /** songs.count_in_bars (1 or 2). */
  countInBars?: number;
  /** songs.pickup_beats: the song starts this many beats before bar 1. */
  pickupBeats?: number;
  /** songs.backing_track: played with a track (no count-in). */
  backingTrack?: boolean;
  /** songs.line_timing (Part B, "Sync lines"). */
  lineTiming?: unknown;
  /** songs.vocal_parts: who sings which part (Part C). */
  vocalParts?: Record<string, unknown>;
  /** setlist_songs.vocal_parts: this gig's override (a deputy sings instead). */
  setlistVocalParts?: Record<string, unknown>;
  /** songs.updated_at: part of the pack's version. */
  updatedAt?: string;
  /** Live v2 (201): songs.first_downbeat_ms, where bar 1 is in the audio file. */
  firstDownbeatMs?: number | null;
  /** Live v2 (201): songs.start_cue, raw (setlistAware.resolveStartCue reads it). */
  startCue?: Record<string, unknown>;
  /** Live v2 (201): setlist_songs.start_cue, this gig's override. */
  setlistStartCue?: Record<string, unknown>;
  /** Live v2 (202, plan S3): songs.arrangement, raw (arrangement.resolveArrangement reads it). */
  arrangement?: Record<string, unknown>;
  /** Live v2 (202): setlist_songs.arrangement, this gig's ("short version tonight"). */
  setlistArrangement?: Record<string, unknown>;
  /** Live v2 (part T): songs.tempo_map, raw (tempoMap.tempoMapFor checks it against `audio`). */
  tempoMap?: Record<string, unknown>;
  /** Live-ready songs (215, D4): songs.track_arrangement, raw: the sections the track plays (arrangement.trackArrangementFor checks it against `audio`). */
  trackArrangement?: Record<string, unknown>;
  /** songs.track_plan (360), raw: the song on its bars (track/plan.asPlan reads it). */
  trackPlan?: Record<string, unknown>;
  /** songs.band_marks (333): the band's signs, styles and colors on it. */
  bandMarks?: BandMarks;
  /** songs.notes: the band's note on the song (shown in the setlist peek). */
  songNotes?: string;
  /** setlist_songs.notes: this gig's note on the song. */
  setlistNotes?: string;
};

/** A setlist song as live mode shows it (StageSong + the live fields). */
export type LiveSong = LiveSongExtras & {
  id?: string;
  songId?: string;
  setNumber?: number;
  /** Its set's name, and whether it is one of the Spares (366). */
  setName?: string;
  spare?: boolean;
  title: string;
  artist?: string;
  duration?: string;
  /** The key it is played in: this setlist's (setlist_songs.key, 330), else the song's. */
  key?: string;
  /** Only when this setlist moves it: the song's own key, the one its lyrics and chart are written in. */
  ownKey?: string;
  bpm?: number;
  lyrics?: string;
  chart?: SongChart;
  audio?: string;
  /** The band's chart PDF in storage (songs.chart_url, sb://song-files/…): kept in the pack with my files (D-21). */
  chartRef?: string;
  /** The song's score, a band file or a link (songs.chart_url): the Score view (case 46). */
  score?: string;
};

/** The song columns live mode reads today. */
export const BASE_SONG_COLUMNS = 'title, artist, duration_seconds, key, bpm, lyrics, chord_chart, audio_url, chart_url, updated_at';
/** And the ones the other parts add (asked for, and dropped while a database doesn't have them yet). */
export const EXTRA_SONG_COLUMNS = 'time_signature, count_in_bars, pickup_beats, backing_track, line_timing, vocal_parts, notes, first_downbeat_ms, start_cue, arrangement, tempo_map, track_arrangement, band_marks, track_plan';

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const posNum = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
const count = (v: unknown, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : undefined;
const obj = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;

/** One `setlist_songs` row with its `song` joined → the song live mode shows. */
export function songFromRow(row: any, unknownTitle: string): LiveSong {
  const song = row?.song ?? {};
  const secs = song.duration_seconds;
  const { chart, marks } = openMarks(song);
  const out: LiveSong = {
    id: str(row?.id),
    songId: str(row?.song_id),
    setNumber: typeof row?.set_number === 'number' ? row.set_number : undefined,
    ...(row?.set_name ? { setName: String(row.set_name) } : {}),
    ...(row?.spare ? { spare: true } : {}),
    title: str(song.title) ?? unknownTitle,
    artist: str(song.artist),
    duration: typeof secs === 'number' && secs > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : undefined,
    key: str(song.key),
    bpm: posNum(song.bpm),
    lyrics: str(song.lyrics),
    chart: chart || undefined,
    // The Regia (stage manager mode) plays it; nobody else loads it.
    audio: str(song.audio_url),
    updatedAt: str(song.updated_at),
  };
  // Only a file the band uploaded can be kept on the device; a link to another site opens online only.
  const chartUrl = str(song.chart_url);
  if (chartUrl && chartUrl.startsWith('sb://song-files/')) out.chartRef = chartUrl;
  if (chartUrl) out.score = chartUrl;
  const ts = str(song.time_signature);
  if (ts && /^\d{1,2}\/\d{1,2}$/.test(ts)) out.timeSignature = ts;
  const bars = count(song.count_in_bars, 8);
  if (bars !== undefined) out.countInBars = bars;
  const pickup = count(song.pickup_beats, 16);
  if (pickup !== undefined) out.pickupBeats = pickup;
  if (typeof song.backing_track === 'boolean') out.backingTrack = song.backing_track;
  const timing = obj(song.line_timing);
  if (timing) out.lineTiming = timing;
  const parts = obj(song.vocal_parts);
  if (parts) out.vocalParts = parts;
  const override = obj(row?.vocal_parts);
  if (override) out.setlistVocalParts = override;
  // Bar 1 set on a file replaced since is not this recording's (case 67).
  const downbeat = bar1For(song.tempo_map, count(song.first_downbeat_ms, 600_000) ?? null, str(song.audio_url));
  if (downbeat) out.firstDownbeatMs = downbeat;
  const cue = obj(song.start_cue);
  if (cue) out.startCue = cue;
  const gigCue = obj(row?.start_cue);
  if (gigCue) out.setlistStartCue = gigCue;
  const arr = obj(song.arrangement);
  if (arr) out.arrangement = arr;
  const gigArr = obj(row?.arrangement);
  if (gigArr) out.setlistArrangement = gigArr;
  const tempo = obj(song.tempo_map);
  if (tempo) out.tempoMap = tempo;
  const trackArr = obj(song.track_arrangement);
  if (trackArr) out.trackArrangement = trackArr;
  const plan = obj(song.track_plan);
  if (plan) out.trackPlan = plan;
  if (marks) out.bandMarks = marks;
  const notes = str(typeof song.notes === 'string' ? song.notes.trim() : undefined);
  if (notes) out.songNotes = notes;
  const gigNotes = str(typeof row?.notes === 'string' ? row.notes.trim() : undefined);
  if (gigNotes) out.setlistNotes = gigNotes;
  // Only here it is played in another key: the words and the chart stay as written, whoever draws them moves them (useKeyInSet).
  const own = out.key ?? (out.chart ? keyLabel(out.chart.key) : undefined);
  const inSet = str(row?.key);
  if (own && inSet && setShift(inSet, own)) {
    out.key = playedKeyOf(inSet, own);
    out.ownKey = own;
  }
  return out;
}

// ── the event ─────────────────────────────────────────────────────────────

/** The event's basics: what live mode and "Go live" need. No money, client or contract. */
export interface LivePackEvent {
  id: string;
  band_id: string;
  title: string;
  event_type: string;
  status?: string;
  event_date: string;
  start_time?: string;
  end_time?: string;
  load_in_time?: string;
  soundcheck_time?: string;
  venue_name?: string;
  venue_city?: string;
  venue_address?: string;
  setlist_id: string;
}

export const PACK_EVENT_FIELDS: readonly string[] = [
  'id', 'band_id', 'title', 'event_type', 'status', 'event_date', 'start_time', 'end_time',
  'load_in_time', 'soundcheck_time', 'venue_name', 'venue_city', 'venue_address', 'setlist_id',
];

/** Only the listed fields: anything else on the row (fee, client, deposit, contract) stays out. */
export function packEventFrom(row: Record<string, unknown>): LivePackEvent {
  const out: Record<string, unknown> = {};
  for (const k of PACK_EVENT_FIELDS) {
    const v = row[k];
    if (typeof v === 'string' && v) out[k] = v;
  }
  // The event's date as the server reads it: coalesce(event_date, date).
  if (!out.event_date && typeof row.date === 'string' && row.date) out.event_date = row.date;
  return out as unknown as LivePackEvent;
}

/** The event as the app shows it (AuthenticatedApp's EventItem): the fields the pack keeps. */
export interface LivePackItem {
  eventId?: string;
  band_id?: string;
  title?: string;
  eventType?: string;
  status?: string;
  date?: string;
  time?: string;
  /** false: `time` is a stand-in (no start time set). */
  timeSet?: boolean;
  endTime?: string;
  loadInTime?: string;
  soundcheckTime?: string;
  venueName?: string;
  venueCity?: string;
  venueAddress?: string;
  setlistId?: string;
}

/** The event on screen → the pack's row (packEventFrom keeps only the basics). */
export const packRowFromItem = (e: LivePackItem): Record<string, unknown> => ({
  id: e.eventId,
  band_id: e.band_id,
  title: e.title,
  event_type: e.eventType,
  event_date: e.date,
  start_time: e.timeSet === false ? undefined : e.time,
  end_time: e.endTime,
  load_in_time: e.loadInTime,
  soundcheck_time: e.soundcheckTime,
  venue_name: e.venueName,
  venue_city: e.venueCity,
  venue_address: e.venueAddress,
  setlist_id: e.setlistId,
});

// ── the pack ──────────────────────────────────────────────────────────────

/** One of my files for a song; `local` = where it is on this device (Capacitor Filesystem). */
export interface LivePackFile {
  id: string;
  song_id: string;
  name: string;
  kind: string;
  ref: string;
  size?: number | null;
  created_at?: string;
  /** `whole`: known to be all here (a copy 1.1.0 made may have broken off: livePackFiles packFileCut). */
  local?: { path: string; directory: string; whole?: boolean };
  /** Downloads that failed in a row while online (the next automatic try waits longer: livePackStore). */
  tries?: number;
  /**
   * Round 7 only (no longer written): "given up" on a dead link. A pack with
   * such a file is not ready; the next refresh tries the file again.
   */
  unavailable?: boolean;
  /** Up to 1.1.0 only (no longer written): over 5 MB, left online only. Not on the device: the pack isn't ready. */
  big?: boolean;
}

export interface LivePackPersonal {
  notes: Array<Pick<PersonalNote, 'id'> & Partial<PersonalNote>>;
  files: LivePackFile[];
}

export interface LivePack {
  v: 1;
  eventId: string;
  bandId: string;
  userId: string;
  setlistId: string;
  event: LivePackEvent;
  songs: LiveSong[];
  /** song id → my notes and files (only mine: RLS user_id = auth.uid()). */
  personal: Record<string, LivePackPersonal>;
  /**
   * song id → the band's chart PDF, on the device like my files (same yes,
   * same store; audit 12-15 D-21: "Open chart" failed in a basement).
   */
  bandCharts?: Record<string, LivePackFile>;
  /** Rehearsals: this occurrence's notes and the band's open notes on these songs. */
  bandNotes?: { date: string; occurrence: RehearsalNote[]; open: RehearsalNote[]; /** When they were read (ISO; packs since 2.2): later than this, the pack doesn't know. */ at?: string };
  version: string;
  /** When it was downloaded (ISO). */
  savedAt: string;
  /** When its songs were read: the files after them can take minutes. */
  rowsAt?: string;
  /** Removed after this (ISO): 24 h after the event ends. */
  expiresAt: string;
  /**
   * Kept while live_pack was switched off (docs/flags.md): the songs and a
   * tidied pack, but not complete. Never fresh for the prefetch, never
   * "Offline ready", never reported to the admins; completed once it's on.
   */
  partial?: boolean;
}

/** Every file the pack keeps on the device: my files and the band's charts. */
export const packFileList = (p: Pick<LivePack, 'personal' | 'bandCharts'> | null | undefined): LivePackFile[] => [
  ...Object.values(p?.personal ?? {}).flatMap((x) => x.files),
  ...Object.values(p?.bandCharts ?? {}),
];

/** FNV-1a, 32 bit, as 8 hex digits: a short, stable fingerprint. */
const fnv = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
};

/**
 * The pack's copy of a song's band chart: id `chart2-<song id>-<SHA-256 of the
 * stored file's ref, 128 bits>`, named after it (`<band>/chart/<uuid>-<name>`
 * → `<name>`). A replaced chart is another file: its own id and path on the
 * device, so the old copy is never reused for it (Codex delta 12-17 H13; a
 * short fingerprint collided, round 4). `chart2-`: no id an older build gave
 * (`chart-…` plus any file name) can spell this path (round 5).
 */
export const bandChartFile = (songId: string, ref: string): LivePackFile => {
  const last = ref.split('/').pop() || '';
  const name = last.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, '').replace(/^\d{10,}-/, '');
  return { id: `chart2-${songId}-${sha256Hex(ref).slice(0, 32)}`, song_id: songId, name: name || 'chart.pdf', kind: 'chart', ref };
};

/** A file in our own storage, whatever the bucket or the age of its reference: it can be kept on the device. A link to another site can't. */
export const isOwnFile = (ref: string): boolean => ref.startsWith('sb://') || /\/storage\/v1\/object\//.test(ref);

/** The songs whose score is a link to another site: it opens only online. */
export const linkedScores = (songs: readonly Pick<LiveSong, 'id' | 'songId' | 'score'>[]): number =>
  new Set(songs.filter((s) => s.score && !isOwnFile(s.score)).map((s) => s.songId ?? s.id)).size;

/** What "ready" leaves out. Null: nothing. */
export const linksText = (n: number | undefined, t: (text: string, vars?: Record<string, string | number>) => string): string | null =>
  !n ? null : n === 1 ? t('1 score is a link: it opens only online') : t('{n} scores are links: they open only online', { n });

/** My files an older pack gave up on (round 7's dead links). */
export const unavailablePackFiles = (p: LivePack | null | undefined): LivePackFile[] =>
  Object.values(p?.personal ?? {}).flatMap((x) => x.files.filter((f) => f.unavailable));

/**
 * Complete and on the device: "Offline ready", and counts for "N of M members
 * ready". Never while one of my files is missing.
 */
export const isPackReady = (p: LivePack | null | undefined): boolean =>
  !!p && !p.partial && p.songs.length > 0 && unavailablePackFiles(p).length === 0;

/**
 * The pack's version: the setlist (order, sets, songs), each song's
 * updated_at and my notes' and files' timestamps. Same content → same version,
 * so devices can report it (live_pack_status) and admins see who is behind.
 */
export function packVersion(
  songs: Array<Pick<LiveSong, 'id' | 'songId' | 'setNumber' | 'setName' | 'spare' | 'updatedAt' | 'setlistNotes' | 'setlistStartCue' | 'setlistArrangement' | 'key' | 'ownKey'>>,
  personal: Record<string, { notes: Array<{ id: string; updated_at?: string }>; files: Array<{ id: string; created_at?: string }> }>,
): string {
  // This gig's note, start cue and arrangement live on the setlist row (no
  // updated_at of their own): hashed in when set, so a pack without them keeps its version.
  const gig = (s: Pick<LiveSong, 'setlistNotes' | 'setlistStartCue' | 'setlistArrangement'>) =>
    s.setlistNotes || s.setlistStartCue || s.setlistArrangement
      ? `:${fnv(`${s.setlistNotes ?? ''}|${s.setlistStartCue ? JSON.stringify(s.setlistStartCue) : ''}${s.setlistArrangement ? `|${JSON.stringify(s.setlistArrangement)}` : ''}`)}`
      : '';
  const order = songs.map((s) => `${s.id ?? ''}:${s.songId ?? ''}:${s.setNumber ?? ''}:${s.updatedAt ?? ''}${gig(s)}${s.ownKey ? `:in ${s.key}` : ''}${s.setName ? `:as ${s.setName}` : ''}${s.spare ? ':spare' : ''}`).join('|');
  const mine = Object.keys(personal)
    .sort()
    .map((id) => {
      const p = personal[id];
      const notes = p.notes.map((n) => `${n.id}@${n.updated_at ?? ''}`).sort().join(',');
      const files = p.files.map((f) => `${f.id}@${f.created_at ?? ''}`).sort().join(',');
      return `${id}=${notes};${files}`;
    })
    .join('|');
  return fnv(order) + fnv(mine);
}

// ── when it goes ──────────────────────────────────────────────────────────

const at = (date: string, time: string | undefined, fallback: string): Date => {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time && /^\d{1,2}:\d{2}/.test(time) ? time : fallback).split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
};

/** When the event ends: its end time (next day when before the start), else the end of its day. */
export function eventEndsAt(e: { event_date: string; start_time?: string; end_time?: string }): Date {
  if (!e.end_time) return at(e.event_date, undefined, '23:59');
  const end = at(e.event_date, e.end_time, '23:59');
  const start = at(e.event_date, e.start_time, '00:00');
  if (end.getTime() < start.getTime()) end.setDate(end.getDate() + 1);
  return end;
}

const HOUR_MS = 60 * 60 * 1000;
/** From 6 hours before it starts until it ends. With no end time: its day, and 4 hours at least. */
export function isTonight(e: { event_date: string; start_time?: string; end_time?: string }, now: Date = new Date()): boolean {
  const start = at(e.event_date, e.start_time, '00:00').getTime();
  const end = eventEndsAt(e).getTime();
  return now.getTime() >= start - 6 * HOUR_MS && now.getTime() <= (e.end_time ? end : Math.max(end, start + 4 * HOUR_MS));
}

export const packExpiresAt = (e: { event_date: string; start_time?: string; end_time?: string }): string =>
  new Date(eventEndsAt(e).getTime() + LIVE_PACK_KEEP_AFTER_MS).toISOString();

export const isPackExpired = (p: Pick<LivePack, 'expiresAt'>, now: Date = new Date()): boolean =>
  !p.expiresAt || now.getTime() > new Date(p.expiresAt).getTime();

// ── which events come down ────────────────────────────────────────────────

export interface LivePackCandidate {
  eventId: string;
  bandId?: string;
  /** "YYYY-MM-DD" (a recurring event: the occurrence). */
  date: string;
  eventType?: string;
  /** The app's status (CONFIRMED, REHEARSAL, QUOTE, DRAFT) or the server's (confirmed, draft…). */
  status?: string;
  setlistId?: string;
  /** I said I can't make it. */
  declined?: boolean;
  /** Its times, for last night's still on past midnight. */
  row?: Record<string, unknown>;
}

/**
 * A band event whose pack comes down by itself: a rehearsal, or a gig that is
 * on. The wizard saves the kind of gig as its type (wedding, club, pub…), so
 * the type alone never decides (Codex review 12-13 A1). Quotes, drafts and
 * cancelled events: no pack. No status known: any type but a quote.
 */
export function packAutoFor(e: { eventType?: string; status?: string }): boolean {
  const type = (e.eventType || '').toLowerCase();
  if (type === 'quote') return false;
  if (type === 'rehearsal') return true;
  if (e.status == null || e.status === '') return !!type;
  return ['confirmed', 'completed', 'rehearsal'].includes(e.status.trim().toLowerCase());
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Band gigs and rehearsals with a setlist, from today (last night's still on
 * past midnight too) to 7 days ahead, that I didn't decline. A recurring event once, at its next occurrence.
 */
export function prefetchCandidates<T extends LivePackCandidate>(events: T[], now: Date = new Date()): T[] {
  const from = ymd(now);
  const last = new Date(now);
  last.setDate(last.getDate() + LIVE_PACK_WINDOW_DAYS);
  const to = ymd(last);
  const byEvent = new Map<string, T>();
  for (const e of events) {
    if (!e.eventId || !e.bandId || !e.setlistId || e.declined) continue;
    if (!packAutoFor(e)) continue;
    if (!e.date || e.date > to || (e.date < from && !endsAfterMidnightNow({ ...e.row, event_date: e.date, band_id: e.bandId }, now))) continue;
    const seen = byEvent.get(e.eventId);
    if (!seen || e.date < seen.date) byEvent.set(e.eventId, e);
  }
  return [...byEvent.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The app's event list holds a repeating event once, on its first date (the
 * calendar views expand it themselves). Each series here moves to its next
 * date still on (nextNight: last night's while it is on past midnight, deleted
 * dates and the end of the series respected), or leaves the list when none is
 * left (Codex review 12-13 A11).
 * Events that don't repeat come back as they are.
 */
export function upcomingOccurrences<T extends { date?: string; is_recurring?: boolean | null; recurrence_rule?: unknown }>(
  events: T[],
  now: Date = new Date(),
): T[] {
  const out: T[] = [];
  for (const e of events) {
    if (!e.is_recurring || !e.recurrence_rule) {
      out.push(e);
      continue;
    }
    const night = nextNight(e as NightRow, now);
    if (night !== null) out.push(night ? (occurrenceOn({ ...e, date: (e.date || '').slice(0, 10) }, night) as T) : e);
  }
  return out;
}

// ── the old copy (localStorage bw-setlist-songs:, PR #93) ─────────────────

/** Each old setlist copy goes to the events that use it; copies no event uses are dropped. */
export function legacyPacksFrom<S>(
  legacy: Record<string, S[]>,
  events: Array<Pick<LivePackCandidate, 'eventId' | 'bandId' | 'setlistId'>>,
): Array<{ eventId: string; bandId: string; setlistId: string; songs: S[] }> {
  const out: Array<{ eventId: string; bandId: string; setlistId: string; songs: S[] }> = [];
  const seen = new Set<string>();
  for (const e of events) {
    if (!e.setlistId || !e.bandId || seen.has(e.eventId)) continue;
    const songs = legacy[e.setlistId];
    if (!songs?.length) continue;
    seen.add(e.eventId);
    out.push({ eventId: e.eventId, bandId: e.bandId, setlistId: e.setlistId, songs });
  }
  return out;
}

/**
 * A silent push said an event's setlist or songs changed (migration 170):
 * `detail.eventId` (iOS native also sets `eventId` on the event itself).
 */
export const LIVE_PACK_REFRESH_EVENT = 'bw:live-pack-refresh';

/** About how much the songs take on the device (text, UTF-8-ish). Files are counted apart. */
export function estimatePackBytes(songs: LiveSong[]): number {
  try {
    return new TextEncoder().encode(JSON.stringify(songs)).length;
  } catch {
    return 0;
  }
}

/** "0.1", "2.3": megabytes with one decimal, never 0 (shown as "About {size} MB"). */
export const packSizeMb = (bytes: number): string => Math.max(0.1, Math.round(bytes / 100_000) / 10).toFixed(1);
