/**
 * Sync lines (docs/plans/live-ready-songs.md §5, part 3): an admin plays the
 * song's track and taps when each line starts; or, with no track, says how
 * many bars each line lasts. Either way the result is `songs.line_timing`
 * (lineTiming.ts, migration 171): ticks from bar 1, so it survives a tempo
 * change, and a hash of the words, so it is dropped when they change.
 *
 * Which lines are tapped: every sung line, and a chord row with nothing sung
 * after it (an intro, a solo, an outro: tap when its chords start). A chord
 * row with sung lines after it starts with the first of them (part 1: it
 * takes no time of its own), so it is not tapped.
 *
 * Pure: no React, no audio.
 */
import { liveLines, lyricsHash, MIN_LINE_TICK, timingFromBars, type LineTiming } from './lineTiming';
import { parseLyrics } from './lyrics';
import { tickMs, type Meter } from './meter';
import { buildTimeline, sectionGroups, type TimelineSong } from './playhead';
import { msForBeats, type TempoSegment } from './tempoMap';

export interface TapLine {
  /** Index in liveLines(). */
  line: number;
  /** The words (a row: its chords, as liveLines shows them). */
  text: string;
  /** A row of chords with nothing sung after it: tap when its chords start. */
  row: boolean;
}

/** Each line in liveLines order: tapped (its index in the taps) or starting with a later line (that line's liveLines index). */
function lineRoles(lyrics: string | null | undefined): { taps: TapLine[]; startsWith: (number | null)[] } {
  const lines = liveLines(lyrics);
  const index = new Map<string, number>();
  lines.forEach((l, i) => index.set(`${l.section}:${l.line}`, i));
  const startsWith: (number | null)[] = lines.map(() => null);
  const rows = new Set<number>();
  parseLyrics(lyrics).forEach((sec, si) => {
    for (const g of sectionGroups(sec.lines)) {
      if (g.row == null) continue;
      const row = index.get(`${si}:${g.row}`);
      if (row == null) continue;
      if (g.sung.length) startsWith[row] = index.get(`${si}:${g.sung[0]}`) ?? null;
      else rows.add(row);
    }
  });
  const taps = lines.flatMap((l, i) => (startsWith[i] == null ? [{ line: i, text: l.text, row: rows.has(i) }] : []));
  return { taps, startsWith };
}

/** The lines tapped, in order. */
export const tapLines = (lyrics: string | null | undefined): TapLine[] => lineRoles(lyrics).taps;

/** What turns a moment of the track into ticks from bar 1. */
export interface TapClock {
  bpm: number | null;
  meter: Meter;
  /** Where bar 1 is in the track (songs.first_downbeat_ms; null: at 0:00). */
  firstDownbeatMs: number | null;
  /** The track's tempo map (tempoMapFor: only the map made for this file). */
  tempo: { segments: TempoSegment[] } | null;
}

/** Beats the tempo map plays from `from` to `to` (ms into the file); before `from`: negative, at its tempo. */
function beatsBetween(segments: TempoSegment[], from: number, to: number): number {
  let s = 0;
  while (s + 1 < segments.length && segments[s + 1].at <= from) s++;
  if (to < from) return -(from - to) / (60000 / segments[s].bpm);
  let t = from;
  let beats = 0;
  for (;;) {
    const beatMs = 60000 / segments[s].bpm;
    const next = s + 1 < segments.length && segments[s + 1].at > t ? segments[s + 1].at : Infinity;
    if (to <= next) return beats + (to - t) / beatMs;
    beats += (next - t) / beatMs;
    t = next;
    s++;
  }
}

/** A moment of the track (ms into the file) in ticks from bar 1 (a pickup: negative). NaN with no BPM. */
export function ticksOfMs(ms: number, clock: TapClock): number {
  const bpm = clock.bpm ?? 0;
  if (!(bpm > 0)) return NaN;
  const bar1 = clock.firstDownbeatMs && clock.firstDownbeatMs > 0 ? clock.firstDownbeatMs : 0;
  // Ticks in one beat of the BPM (4/4: 1; 6/8, the dotted quarter: 3).
  const perBeat = 60000 / bpm / tickMs(clock.meter, bpm);
  const beats = clock.tempo?.segments?.length ? beatsBetween(clock.tempo.segments, bar1, ms) : (ms - bar1) / (60000 / bpm);
  return beats * perBeat;
}

/** The other way round: where a tick falls in the track (ms into the file). */
export function msOfTicks(tick: number, clock: TapClock): number {
  const bpm = clock.bpm ?? 0;
  if (!(bpm > 0)) return NaN;
  const bar1 = clock.firstDownbeatMs && clock.firstDownbeatMs > 0 ? clock.firstDownbeatMs : 0;
  const beats = (tick * tickMs(clock.meter, bpm)) / (60000 / bpm);
  return clock.tempo?.segments?.length ? msForBeats(clock.tempo.segments, bar1, beats) : bar1 + beats * (60000 / bpm);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Every line moved together, ms of the track (minus: earlier). What a line keeps beside its start (two voices, to tap again) stays. */
export function moveLines(timing: LineTiming, byMs: number, clock: TapClock): LineTiming {
  if (!byMs) return timing;
  const at = timing.at.map((x) => Math.max(MIN_LINE_TICK, round2(ticksOfMs(msOfTicks(x, clock) + byMs, clock))));
  return { ...timing, at, ...(timing.ms ? { ms: timing.ms.map((m) => m + byMs) } : {}) };
}

/** Every line tapped (ms into the track, tapLines order) → the song's line timing; null when something is missing. */
export function timingFromTaps(lyrics: string, taps: number[], clock: TapClock): LineTiming | null {
  const { taps: order, startsWith } = lineRoles(lyrics);
  if (!order.length || taps.length !== order.length || !(clock.bpm && clock.bpm > 0)) return null;
  const at = new Array<number>(startsWith.length).fill(0);
  let last = MIN_LINE_TICK;
  order.forEach((t, k) => {
    // In order: a slip (a tap earlier than the one before) lands on the one before.
    last = Math.max(last, round2(ticksOfMs(taps[k], clock)));
    at[t.line] = last;
  });
  // A row with sung lines after it: where the first of them starts.
  startsWith.forEach((first, i) => {
    if (first != null) at[i] = at[first];
  });
  if (at.some((x) => !Number.isFinite(x))) return null;
  return { v: 1, hash: lyricsHash(lyrics), at, mode: 'tap' };
}

/** Tapping along: the moments tapped so far (ms into the track). */
export interface TapState {
  taps: number[];
}

export const TAP_START: TapState = { taps: [] };

export type TapAction = { type: 'tap'; ms: number; total: number } | { type: 'undo' } | { type: 'back'; to: number } | { type: 'reset' } | { type: 'use'; taps: number[] };

export function tapReducer(state: TapState, action: TapAction): TapState {
  switch (action.type) {
    case 'tap':
      return state.taps.length >= action.total ? state : { taps: [...state.taps, action.ms] };
    case 'undo':
      return { taps: state.taps.slice(0, -1) };
    case 'back':
      // The track went back: the lines tapped after that moment are tapped again.
      return { taps: state.taps.filter((ms) => ms <= action.to) };
    case 'reset':
      return TAP_START;
    case 'use':
      return { taps: [...action.taps] };
  }
}

/**
 * Bars per line (liveLines order) as Live estimates them today (part 1), to
 * start "bars per line" from: a row with sung lines after it 0, the last
 * line up to the song's end.
 */
export function barsPerLineEstimate(song: {
  lyrics: string;
  bpm?: number | null;
  timeSignature?: string | null;
  durationSeconds?: number | null;
  chart?: TimelineSong['chart'];
}): number[] {
  const tl = buildTimeline({ lyrics: song.lyrics, bpm: song.bpm, timeSignature: song.timeSignature, durationSeconds: song.durationSeconds, chart: song.chart });
  if (!tl || tl.lines.length !== liveLines(song.lyrics).length) return liveLines(song.lyrics).map(() => 2);
  return tl.lines.map((at, i) => Math.max(0, Math.round((i + 1 < tl.lines.length ? tl.lines[i + 1] : tl.bars.length) - at)));
}

/** Bars per line → the song's line timing (mode 'bars'). */
export const timingFromLineBars = (lyrics: string, bars: number[], meter: Meter): LineTiming => timingFromBars(lyrics, bars, meter.num);
