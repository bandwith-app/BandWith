/**
 * How a recording's time is counted: its tempo (one, or changing) and where its bar 1 is
 * (songs.tempo_map, songs.first_downbeat_ms). In the song editor it is one field of the draft: seen, heard and
 * changed there, written by the song's own Save, whether its file is stored or just picked.
 *
 * Pure: no React, no network.
 */
import type { TranslateVars } from '@/lib/i18n';
import type { ArrangementEntry } from './arrangement';
import { asLineTiming, type LineTiming } from './lineTiming';
import type { ClockRow } from './lrc';
import { audioKey, tempoMapFor, TEMPO_MAX_BPM, TEMPO_MIN_BPM, type TempoMap, type TempoSegment, type TempoSource } from './tempoMap';
import { bar1For, bar1Marker, type Bar1Marker } from './trackBar1';

export interface RecordingTime {
  /** One: steady, at its exact tempo. None: the song's BPM all through. */
  segments: TempoSegment[];
  source: TempoSource;
  /** ms into the file; null: nobody said. */
  bar1: number | null;
}

/** Not saved yet. */
export interface DraftClock extends RecordingTime {
  /** Its recording: the stored file, or the picked one's name and size (songDraft.frontId). */
  on: string;
  /** What the song had when this was made (timeKey): someone else's since then is never written over without asking. */
  was?: string;
}

/** When each line starts, set here: the lines as they were then, and the file they were tapped on (null: bars per line, no file). */
export interface DraftLines {
  on: string | null;
  lyrics: string;
  timing: LineTiming | null;
  /** What their beats were counted with: changed since, they are placed again (lrc.linesPlacedAgain). */
  counted?: ClockRow;
  was?: string;
}

/** The song parts the file plays, set here (null: as written). */
export interface DraftParts {
  on: string;
  order: ArrangementEntry[] | null;
  was?: string;
}

/** What the song had, to notice someone else's change (as `was`). */
export const linesKey = (raw: unknown): string => JSON.stringify([asLineTiming(raw)].map((x) => (x ? [x.hash, x.at, x.over ?? []] : null)));
export const partsKey = (raw: unknown): string => {
  const r = raw as { audio?: unknown; order?: { at?: unknown; label?: unknown }[] } | null | undefined;
  return JSON.stringify(r && Array.isArray(r.order) ? [r.audio ?? null, r.order.map((e) => [e?.at ?? null, e?.label ?? null])] : null);
};

export interface TimeRow {
  tempo_map?: unknown;
  first_downbeat_ms?: number | null;
}

export const NO_TIME: RecordingTime = { segments: [], source: 'tap', bar1: null };

/** What the song has for this file (what it has for another is not this one's). */
export function timeOf(row: TimeRow, audio: string | null | undefined): RecordingTime {
  const map = tempoMapFor(row.tempo_map, audio);
  return { segments: map?.segments ?? [], source: map?.source ?? 'tap', bar1: audio ? bar1For(row.tempo_map, row.first_downbeat_ms, audio) : null };
}

/** The same whoever wrote it, whatever order the database gives its keys back in. */
export function timeKey(row: TimeRow): string {
  const m = row.tempo_map as { audio?: unknown; segments?: { at: number; bpm: number }[] } | null | undefined;
  return JSON.stringify([m?.audio ?? null, (Array.isArray(m?.segments) ? m.segments : []).map((s) => [s?.at, s?.bpm]), row.first_downbeat_ms ?? null]);
}

export const sameTime = (a: RecordingTime, b: RecordingTime): boolean => a.bar1 === b.bar1 && JSON.stringify(a.segments.map((s) => [s.at, s.bpm])) === JSON.stringify(b.segments.map((s) => [s.at, s.bpm]));

/** The columns it is stored in. Bar 1 alone keeps which file it was heard on (trackBar1.bar1Marker). */
export function timeColumns(time: RecordingTime, audio: string): { tempo_map: TempoMap | Bar1Marker | null; first_downbeat_ms: number | null } {
  const bar1 = time.bar1 == null ? null : Math.min(600_000, Math.max(0, Math.round(time.bar1)));
  const map = time.segments.length ? ({ v: 1, audio: audioKey(audio), source: time.source, segments: time.segments } as TempoMap) : null;
  return { tempo_map: map ?? (bar1 != null ? bar1Marker(audio) : null), first_downbeat_ms: bar1 };
}

/** ÷2, ×2: the same beats counted the other way, everywhere. Null: it can't go that far. */
export function scaledTime<T extends RecordingTime>(time: T, by: number): T | null {
  const segments = time.segments.map((s) => ({ ...s, bpm: Math.round(s.bpm * by * 1000) / 1000 }));
  return segments.every((s) => s.bpm >= TEMPO_MIN_BPM && s.bpm <= TEMPO_MAX_BPM) ? { ...time, segments } : null;
}

export interface TempoLine {
  /** From this moment of the file (ms). */
  at: number;
  /** Until this one (Infinity: the end). */
  to: number;
  /** Whole, as a musician says it. */
  bpm: number;
  /** The segments it stands for: they stay stored as they are. */
  from: number;
  count: number;
}

/** So close that nobody calls it another tempo. */
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, 0.018 * Math.max(a, b));
/** A tempo held for less than this is on the way to the next one, not a tempo of its own. */
const HELD_MS = 4_000;
/** Nor is it one when the song opens with it for less than this many beats, close to the one it settles on: a band finding its feet. */
const SETTLES_BEATS = 12;
const settling = (l: { held: number; bpm: number }, next: { bpm: number }) => (l.held * l.bpm) / 60_000 < SETTLES_BEATS && Math.abs(Math.log(l.bpm / next.bpm)) < 0.1;

/**
 * The tempo in a few lines a musician reads: "118", or "118, from 1:32 128". A map made from a click track has a
 * segment for every breath of it: those within a couple of BPM are one line, and what doesn't last is left out.
 */
export function tempoLines(segments: readonly TempoSegment[], bar1 = 0): TempoLine[] {
  const end = (i: number) => segments[i + 1]?.at ?? Infinity;
  const lines: (TempoLine & { held: number; sum: number })[] = [];
  const span = (i: number) => (end(i) === Infinity ? 30_000 : end(i) - Math.max(segments[i].at, 0));
  segments.forEach((s, i) => {
    if (end(i) <= bar1 && segments.length > 1 && i < segments.length - 1) return; // only the count-in is before bar 1
    const last = lines[lines.length - 1];
    const ms = span(i);
    if (last && near(last.sum / last.held, s.bpm)) {
      last.to = end(i);
      last.count = i - last.from + 1;
      last.held += ms;
      last.sum += s.bpm * ms;
    } else lines.push({ at: lines.length ? s.at : Math.max(s.at, 0), to: end(i), bpm: s.bpm, from: i, count: 1, held: ms, sum: s.bpm * ms });
  });
  // What doesn't last goes to the line before it (the first one: to the one after), and equal neighbors join.
  const kept: typeof lines = [];
  for (const l of lines) {
    const last = kept[kept.length - 1];
    const brief = l.held < HELD_MS && lines.length > 1;
    if (last && (brief || near(last.sum / last.held, l.sum / l.held))) {
      last.to = l.to;
      last.count = l.from + l.count - last.from;
      if (!brief) {
        last.held += l.held;
        last.sum += l.sum;
      }
    } else if (last && (last.held < HELD_MS || (kept.length === 1 && settling(last, l)))) kept[kept.length - 1] = { ...l, at: last.at, from: last.from, count: l.from + l.count - last.from };
    else kept.push({ ...l });
  }
  return kept.map(({ held, sum, ...l }) => ({ ...l, bpm: Math.round(sum / held) }));
}

/** A line changed by hand: its segments become one at this tempo; the others stay as they are. */
export function withLine(segments: readonly TempoSegment[], line: TempoLine, to: { at?: number; bpm?: number }): TempoSegment[] {
  const at = to.at ?? line.at;
  const mine = to.bpm != null ? [{ at, bpm: to.bpm }] : segments.slice(line.from, line.from + line.count).map((s, i) => (i ? s : { ...s, at })).filter((s, i) => !i || s.at > at);
  return [...segments.slice(0, line.from).filter((s) => s.at < at), ...mine, ...segments.slice(line.from + line.count).filter((s) => s.at > at)];
}

/** A change taken away: the tempo before it goes on. */
export const withoutLine = (segments: readonly TempoSegment[], line: TempoLine): TempoSegment[] => segments.filter((_, i) => i < line.from || i >= line.from + line.count);

/** A new change by hand, from `at`. `bpm`: the song's, before it where it has no tempo written yet. */
export function withChange(segments: readonly TempoSegment[], songBpm: number, at: number, bpm: number): TempoSegment[] {
  const before = segments.length ? segments.filter((s) => s.at < at) : at > 0 ? [{ at: 0, bpm: songBpm }] : [];
  return [...before, { at, bpm }, ...segments.filter((s) => s.at > at)];
}

/** 83,400 → "1:23". */
export const minutes = (ms: number): string => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

/** 83,412 → "1:23.4". */
export const moment = (ms: number) => `${Math.floor(ms / 60000)}:${((Math.floor(ms / 100) % 600) / 10).toFixed(1).padStart(4, '0')}`;

type T = (key: string, vars?: TranslateVars) => string;

/** "Steady, 118 BPM", "1 tempo change"… */
export const changesText = (lines: readonly TempoLine[], t: T): string =>
  lines.length > 2 ? t('{n} tempo changes', { n: lines.length - 1 }) : lines.length === 2 ? t('1 tempo change') : lines.length ? t('Steady, {bpm} BPM', { bpm: lines[0].bpm }) : t('None');

/** A song's tempo summed up, its BPM first: "118 BPM · 1 tempo change". `bpm`: the song's own, where it is known. */
export const tempoText = (lines: readonly TempoLine[], t: T, bpm: number | null = null): string =>
  lines.length > 1 ? `${bpm ?? lines[0].bpm} BPM · ${changesText(lines, t)}` : changesText(lines, t);

/** In words: "Steady, 118 BPM · Bar 1 at 0:02". */
export function clockText(time: RecordingTime, t: T): string {
  const lines = tempoLines(time.segments, time.bar1 ?? 0);
  return [
    lines.length ? tempoText(lines, t) : null,
    time.bar1 != null ? t('Bar 1 at {time}', { time: minutes(time.bar1) }) : null,
  ]
    .filter(Boolean)
    .join(' · ') || t('None');
}
