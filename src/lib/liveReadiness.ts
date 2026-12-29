/**
 * "Ready for live" (docs/plans/live-ready-songs.md §4): what a song is
 * missing to be followed in Live mode, checked before the gig, not on stage.
 *
 * | check  | ok when                                            | else              |
 * | tempo  | a BPM                                              | fix               |
 * | bar1   | no track, or bar 1 set in the track (even at 0:00) | fix               |
 * | chords | a chart, inline chords or chord rows, or, with nothing written, a digital score | words only, or nothing written: info |
 * | lines  | a "Sync lines" timing made for these words         | estimated: info; synced for other words, lines new since (retap), or tapped along a track since cut: fix |
 * | length | the lyrics' length within ×1.5 of the track's      | track shorter: fix |
 *
 * A cut track with its sections marked (D4, songs.track_arrangement): the
 * length compares the sections it plays, not the whole song.
 *
 * Copy lives with the UI (LiveReadiness.tsx): here only keys and details.
 * Admins see the fixes, members the status (decision D5). Pure.
 */
import { keyLabel } from './ireal';
import { playsInLive } from './track/live';
import { LONGEST_MS } from './track/longest';
import { bar1For } from './trackBar1';
import { asSongChart, type SongChart } from './ireal';
import { asLineTiming, validLineTiming } from './lineTiming';
import { chordRow, parseLyrics, splitChords } from './lyrics';
import { barStarts, buildTimeline } from './playhead';
import { trackArrangementFor } from './arrangement';
import { planPlayed } from './track/timeline';
import { retapLineNumbers } from './lineTimingCarry';

export interface ReadinessSong {
  bpm?: number | null;
  lyrics?: string | null;
  chart?: SongChart | null;
  /** The bars of its digital score (score/stage.ts withScore). */
  form?: SongChart | null;
  timeSignature?: string | null;
  /** The song's length (songs.duration_seconds). */
  durationSeconds?: number | null;
  /** The track played with the song (songs.audio_url). */
  audio?: string | null;
  /** Where bar 1 is in the track (songs.first_downbeat_ms, 201). */
  firstDownbeatMs?: number | null;
  lineTiming?: unknown;
  /** The sections the cut track plays (songs.track_arrangement, raw; for `audio` only). */
  trackArrangement?: unknown;
  /** The song on its bars, as the Track page has it (songs.track_plan, raw; for `audio` only). */
  trackPlan?: unknown;
  /** Its PDF or photos (songs.chart_url): Live shows the pages. */
  pages?: string | null;
  /** The key it is played in, to see whether its track can be moved there. */
  key?: string | null;
  backingTrack?: boolean;
}

export type ReadinessKey = 'tempo' | 'bar1' | 'chords' | 'lines' | 'length';
export type ReadinessStatus = 'ok' | 'fix' | 'info';
export type ReadinessDetail =
  | 'set'
  | 'missing'
  | 'noTrack'
  | 'unset'
  | 'chart'
  | 'score'
  | 'inline'
  | 'rows'
  | 'none'
  | 'nothing'
  | 'pages'
  | 'synced'
  /** No words, so no lines to time. */
  | 'noWords'
  | 'estimated'
  /** Estimated with no length to go by. */
  | 'guessed'
  | 'stale'
  | 'trackCut'
  | 'retap'
  | 'matches'
  | 'sections'
  | 'unknown'
  | 'trackShorter'
  /** Another key tonight, and too long to be moved there. */
  | 'longKey';

export interface ReadinessCheck {
  key: ReadinessKey;
  status: ReadinessStatus;
  detail: ReadinessDetail;
  /** 'retap': the lines to tap again, as the Lyrics timing screen numbers them (case 40). */
  lines?: number[];
}

export interface Readiness {
  checks: ReadinessCheck[];
  /** Checks to fix (information doesn't count). */
  toFix: number;
  /** Nothing to fix. */
  ready: boolean;
  /** Live can follow it at all (a BPM and something to follow). */
  follows: boolean;
}

/** The lyrics may be this many times the track's length (or the track this much shorter). */
export const LENGTH_TOLERANCE = 1.5;

const hasChart = (chart: SongChart | null | undefined) => !!chart?.sections?.some((s) => s.bars?.length);

/** How the chords are written in the lyrics: rows, inline, or none. */
function lyricChords(lyrics: string | null | undefined): 'rows' | 'inline' | 'none' {
  let inline = false;
  for (const sec of parseLyrics(lyrics)) {
    for (const line of sec.lines) {
      if (chordRow(line)) return 'rows';
      if (splitChords(line)) inline = true;
    }
  }
  return inline ? 'inline' : 'none';
}

/** The song as written (or the sections a cut track plays), at its BPM, in ms (no duration fit): null when it can't be timed. */
function writtenMs(song: ReadinessSong, track: { v: 1; order: unknown[] } | null): number | null {
  if (!song.bpm || song.bpm <= 0) return null;
  const tl = buildTimeline({
    chart: song.chart,
    lyrics: song.lyrics,
    form: song.form,
    bpm: song.bpm,
    timeSignature: song.timeSignature,
    ...(track ? { arrangement: { ...track, track: true }, trackCut: true } : {}),
  });
  if (!tl) return null;
  const starts = barStarts(tl, song.bpm);
  return starts[starts.length - 1];
}

export function liveReadiness(song: ReadinessSong): Readiness {
  const chart = hasChart(song.chart) ? song.chart : null;
  const words = !!song.lyrics?.trim() && parseLyrics(song.lyrics).length > 0;
  // Followed only when nothing else is written (playhead.ts).
  const score = !chart && !words && hasChart(song.form);
  const track = !!song.audio?.trim();
  const sections = track ? trackArrangementFor(song.trackArrangement, song.audio) : null;
  const checks: ReadinessCheck[] = [];

  checks.push(song.bpm && song.bpm > 0 ? { key: 'tempo', status: 'ok', detail: 'set' } : { key: 'tempo', status: 'fix', detail: 'missing' });

  if (!track) checks.push({ key: 'bar1', status: 'ok', detail: 'noTrack' });
  else if (typeof song.firstDownbeatMs === 'number' && song.firstDownbeatMs >= 0) checks.push({ key: 'bar1', status: 'ok', detail: 'set' });
  else checks.push({ key: 'bar1', status: 'fix', detail: 'unset' });

  if (chart) checks.push({ key: 'chords', status: 'ok', detail: 'chart' });
  else if (score) checks.push({ key: 'chords', status: 'ok', detail: 'score' });
  // Its chords are on the pages of the PDF or the photos.
  else if (song.pages && (!words || lyricChords(song.lyrics) === 'none')) checks.push({ key: 'chords', status: 'ok', detail: 'pages' });
  // Nothing written (hub, #448): Live still plays the track, the click and the bars; not a blocker.
  else if (!words) checks.push({ key: 'chords', status: 'info', detail: 'nothing' });
  else {
    const how = lyricChords(song.lyrics);
    checks.push(how === 'none' ? { key: 'chords', status: 'info', detail: 'none' } : { key: 'chords', status: 'ok', detail: how });
  }

  const timing = words ? validLineTiming(song.lineTiming, song.lyrics) : null;
  // The words changed and some lines are new (case 40): those lines need their time tapped again.
  const retap = timing ? retapLineNumbers(song.lyrics, timing.retap) : [];
  // Tapped along the whole track, then its sections marked (D4): the taps don't fit the cut.
  if (timing && sections && timing.mode === 'tap') checks.push({ key: 'lines', status: 'fix', detail: 'trackCut' });
  else if (retap.length) checks.push({ key: 'lines', status: 'fix', detail: 'retap', lines: retap });
  else if (!words) checks.push({ key: 'lines', status: 'ok', detail: 'noWords' });
  else if (timing) checks.push({ key: 'lines', status: 'ok', detail: 'synced' });
  // Synced, then the words changed (part 3): the sync no longer applies.
  else if (asLineTiming(song.lineTiming)) checks.push({ key: 'lines', status: 'fix', detail: 'stale' });
  else checks.push({ key: 'lines', status: 'info', detail: song.durationSeconds && song.durationSeconds > 0 ? 'estimated' : 'guessed' });

  const written = track && song.durationSeconds && song.durationSeconds > 0 ? writtenMs(song, sections) : null;
  const moved = playsInLive({ ...song, key: song.key ?? keyLabel(song.chart?.key) }, false);
  if (!track) checks.push({ key: 'length', status: 'ok', detail: 'noTrack' });
  // Said here, before anybody is on stage (track/mix.LONGEST_MS).
  else if (moved?.shift && (song.durationSeconds ?? 0) * 1000 > LONGEST_MS) checks.push({ key: 'length', status: 'fix', detail: 'longKey' });
  // Somebody listened to the track and said its sections are the song's.
  else if (planPlayed(song.trackPlan, song.audio, song)?.file) checks.push({ key: 'length', status: 'ok', detail: 'sections' });
  else if (written == null) checks.push({ key: 'length', status: 'ok', detail: 'unknown' });
  else if (written > song.durationSeconds! * 1000 * LENGTH_TOLERANCE) checks.push({ key: 'length', status: 'fix', detail: 'trackShorter' });
  else checks.push({ key: 'length', status: 'ok', detail: sections ? 'sections' : 'matches' });

  const toFix = checks.filter((c) => c.status === 'fix').length;
  return { checks, toFix, ready: toFix === 0, follows: !!song.bpm && song.bpm > 0 && (!!chart || words || score) };
}

/** A songs row (services/songs Song, with the live columns a full song carries). */
export interface SongRowLike {
  bpm?: number | null;
  lyrics?: string | null;
  chord_chart?: unknown;
  /** The bars of its digital score. */
  form?: SongChart | null;
  time_signature?: string | null;
  duration_seconds?: number | null;
  audio_url?: string | null;
  first_downbeat_ms?: number | null;
  /** Which file bar 1 was set on (trackBar1.bar1Marker): a new recording asks for it again. */
  tempo_map?: unknown;
  line_timing?: unknown;
  track_arrangement?: unknown;
  track_plan?: unknown;
  chart_url?: string | null;
  key?: string | null;
  backing_track?: boolean | null;
}

export const readinessOfSong = (s: SongRowLike) =>
  liveReadiness({
    bpm: s.bpm,
    lyrics: s.lyrics,
    chart: asSongChart(s.chord_chart),
    form: s.form,
    timeSignature: s.time_signature,
    durationSeconds: s.duration_seconds,
    audio: s.audio_url,
    firstDownbeatMs: bar1For(s.tempo_map, s.first_downbeat_ms ?? null, s.audio_url),
    lineTiming: s.line_timing,
    trackArrangement: s.track_arrangement,
    trackPlan: s.track_plan,
    pages: s.chart_url,
    key: s.key ?? undefined,
    backingTrack: s.backing_track ?? undefined,
  });

/** A setlist song as live mode loads it (livePack.LiveSong): its length is "m:ss". */
export interface LiveSongLike {
  title: string;
  /** Said with the title, as in every list of songs. */
  artist?: string;
  key?: string;
  ownKey?: string;
  bpm?: number;
  lyrics?: string;
  chart?: SongChart;
  form?: SongChart;
  timeSignature?: string;
  duration?: string;
  audio?: string;
  firstDownbeatMs?: number | null;
  lineTiming?: unknown;
  trackArrangement?: unknown;
  score?: string | null;
  trackPlan?: unknown;
  backingTrack?: boolean;
}

const seconds = (d: string | undefined) => {
  const m = d?.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
};

export const readinessOfLiveSong = (s: LiveSongLike) =>
  liveReadiness({
    bpm: s.bpm,
    lyrics: s.lyrics,
    chart: s.chart,
    form: s.form,
    timeSignature: s.timeSignature,
    durationSeconds: seconds(s.duration),
    audio: s.audio,
    firstDownbeatMs: s.firstDownbeatMs,
    lineTiming: s.lineTiming,
    trackArrangement: s.trackArrangement,
    trackPlan: s.trackPlan,
    pages: s.score,
    key: s.key,
    backingTrack: s.backingTrack,
  });

/** No words, no chords, no score and no pages: Live has nothing to show (not a blocker, a band may play by ear). */
export const nothingWritten = (r: Readiness): boolean => r.checks.some((c) => c.key === 'chords' && c.detail === 'nothing');

/** A setlist: the songs with something to fix, and those with nothing to show (third walk Q2), in setlist order. */
export function setlistReadiness<T extends LiveSongLike>(songs: T[]): { total: number; notReady: { song: T; readiness: Readiness }[]; unwritten: T[] } {
  const all = songs.map((song) => ({ song, readiness: readinessOfLiveSong(song) }));
  return { total: songs.length, notReady: all.filter((x) => !x.readiness.ready), unwritten: all.filter((x) => nothingWritten(x.readiness)).map((x) => x.song) };
}
