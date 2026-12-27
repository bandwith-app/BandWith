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

/** So close that nobody calls it another tempo: rounded, tapped, or a band breathing. */
export const sameBpm = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, 0.018 * Math.max(a, b));
/** A tempo held for less than this is on the way to the next one, not a tempo of its own. */
const HELD_MS = 4_000;
/** Nor is one or two beats, however long: a stop (at 20, the slowest a map can say, two and a half last 7.5 s). */
const STOP_BEATS = 2.5;
const STOP_MS = 7_500;
/** Nor is it one when the song opens with it for less than this many beats, close to the one it settles on: a band finding its feet. */
const SETTLES_BEATS = 12;

const lasts = (segments: readonly TempoSegment[], i: number) => (i + 1 < segments.length ? segments[i + 1].at - Math.max(segments[i].at, 0) : 30_000);
/** How long each beat of the map counts, so that the same music counted double or half says the same: the song's main tempo is taken between 45 and 90. */
function beatIs(segments: readonly TempoSegment[]): number {
  const by = segments.map((s, i) => ({ bpm: s.bpm, ms: Math.max(0, lasts(segments, i)) })).sort((a, b) => a.bpm - b.bpm);
  let left = by.reduce((n, s) => n + s.ms, 0) / 2;
  const main = by.find((s) => (left -= s.ms) <= 0)?.bpm ?? 60;
  return 2 ** -Math.floor(Math.log2(main / 45));
}
/** Past what a map can say: below 20 (-1), above 400 (1). `at`: at the limits too, where a stop is held (scaledTime). */
const past = (bpm: number, at = 0) => (bpm < TEMPO_MIN_BPM + at ? -1 : bpm > TEMPO_MAX_BPM - at ? 1 : 0);
/** Too short to be a tempo of its own. */
const brief = (ms: number, beats: number) => ms < HELD_MS || (ms < STOP_MS && beats < STOP_BEATS);

/**
 * The tempo in a few lines a musician reads: "118", or "118, from 1:32 128". A map made from a click track has a
 * segment for every breath of it: those within a couple of BPM are one line, and what doesn't last is left out.
 */
export function tempoLines(segments: readonly TempoSegment[], bar1 = 0): TempoLine[] {
  const end = (i: number) => segments[i + 1]?.at ?? Infinity;
  const lines: (TempoLine & { held: number; sum: number })[] = [];
  const one = beatIs(segments);
  const beats = (l: { sum: number }) => (l.sum / 60_000) * one;
  const passes = (l: { held: number; sum: number }) => brief(l.held, beats(l)) || past(l.sum / l.held, 0.01) !== 0;
  const settling = (l: (typeof lines)[number], next: { bpm: number }) => beats(l) < SETTLES_BEATS && Math.abs(Math.log(l.bpm / next.bpm)) < 0.1;
  segments.forEach((s, i) => {
    if (end(i) <= bar1 && segments.length > 1 && i < segments.length - 1) return; // only the count-in is before bar 1
    const last = lines[lines.length - 1];
    const ms = lasts(segments, i);
    if (last && sameBpm(last.sum / last.held, s.bpm)) {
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
    const passing = passes(l) && lines.length > 1;
    if (last && (passing || sameBpm(last.sum / last.held, l.sum / l.held))) {
      last.to = l.to;
      last.count = l.from + l.count - last.from;
      if (!passing) {
        last.held += l.held;
        last.sum += l.sum;
      }
    } else if (last && (passes(last) || (kept.length === 1 && settling(last, l)))) kept[kept.length - 1] = { ...l, at: last.at, from: last.from, count: l.from + l.count - last.from };
    else kept.push({ ...l });
  }
  return kept.map(({ held, sum, ...l }) => ({ ...l, bpm: Math.round(sum / held) }));
}

/** A map's segments, and which beat of theirs is at a moment. */
function counting(segments: readonly TempoSegment[], bar1: number) {
  const on: number[] = [0];
  for (let i = 1; i < segments.length; i++) on.push(on[i - 1] + ((segments[i].at - segments[i - 1].at) * segments[i - 1].bpm) / 60_000);
  const last = (yes: (i: number) => boolean) => {
    let i = segments.length - 1;
    while (i > 0 && !yes(i)) i--;
    return i;
  };
  const raw = (ms: number) => {
    const i = last((k) => segments[k].at <= ms);
    return on[i] + ((ms - segments[i].at) * segments[i].bpm) / 60_000;
  };
  const zero = raw(bar1);
  return {
    beatAt: (ms: number) => raw(ms) - zero,
    msAt: (beat: number) => {
      const i = last((k) => on[k] <= beat + zero);
      return segments[i].at + ((beat + zero - on[i]) * 60_000) / segments[i].bpm;
    },
  };
}
/** The stretches of a map that, counted `by`, go past what a map can say: from one segment to before another. */
function stretchesPast(segments: readonly TempoSegment[], by: number) {
  const out: { from: number; to: number; side: number; ms: number; beats: number }[] = [];
  segments.forEach((s, i) => {
    const side = past(s.bpm * by);
    if (!side) return;
    const ms = Math.max(0, lasts(segments, i));
    const last = out[out.length - 1];
    if (last?.to === i && last.side === side) Object.assign(last, { to: i + 1, ms: last.ms + ms, beats: last.beats + (ms * s.bpm) / 60_000 });
    else out.push({ from: i, to: i + 1, side, ms, beats: (ms * s.bpm) / 60_000 });
  });
  return out;
}

/** The first tempo of a map that can't be counted `by` (÷2, ×2): it holds, and it would go past 20 or 400. */
export function cantCount(segments: readonly TempoSegment[], by: number): TempoSegment | null {
  const one = beatIs(segments);
  const s = stretchesPast(segments, by).find((x) => !brief(x.ms, x.beats * one));
  return s ? segments[s.from] : null;
}

/**
 * ÷2, ×2: the same beats counted the other way, everywhere. Null: one of its tempos can't go that far (cantCount).
 *
 * A stop is no tempo: where it can't go that far it is held at 20 (or 400), and what is beside it makes up for it, so
 * every bar after it still falls where it did.
 */
export function scaledTime<T extends RecordingTime>(time: T, by: number): T | null {
  if (!time.segments.length || cantCount(time.segments, by)) return time.segments.length ? null : time;
  const was = time.segments.map((s) => ({ ...s, bpm: s.bpm * by }));
  const { beatAt, msAt } = counting(was, time.bar1 ?? was[0]?.at ?? 0);
  const out: TempoSegment[] = [];
  const put = (at: number, bpm: number) => {
    while (out.length && out[out.length - 1].at >= at) out.pop();
    out.push({ at, bpm: Math.round(bpm * 1000) / 1000 });
  };
  /** The map is written up to here. */
  let done = -Infinity;
  const stops = new Map(stretchesPast(time.segments, by).map((x) => [x.from, x]));
  for (let i = 0; i < was.length; i++) {
    const end = was[i + 1]?.at ?? Infinity;
    if (end <= done) continue;
    const stop = stops.get(i);
    if (!stop) {
      put(Math.max(was[i].at, done), was[i].bpm);
      continue;
    }
    const before = done;
    const cap = stop.side < 0 ? TEMPO_MIN_BPM : TEMPO_MAX_BPM;
    const starts = Math.max(was[i].at, done);
    const ends = was[stop.to]?.at ?? Infinity;
    const bar1 = time.bar1 != null && time.bar1 > starts && time.bar1 < ends ? time.bar1 : null;
    if (bar1 != null) put(starts, cap);
    // How far the true beats are ahead of the held ones from `a` to `e`: none, once it is made up for.
    const ahead = (a: number, e: number) => beatAt(e) - beatAt(a) - ((e - a) * cap) / 60_000;
    // First in what goes before it, up to the last beat there: that one stays.
    let a = bar1 ?? starts;
    done = ends;
    // Before bar 1 no bar is counted.
    if (ends < Infinity && ends > (time.bar1 ?? -Infinity)) {
      let far = bar1 ?? Math.max(msAt(Math.floor(beatAt(starts) + 1e-6)), was[0].at, before);
      if (ahead(far, ends) * stop.side < 0) {
        for (let k = 0; k < 40; k++) {
          const half = (a + far) / 2;
          if (ahead(half, ends) * stop.side < 0) far = half;
          else a = half;
        }
      } else {
        // Then after it, until the tempo there is on the same beat again.
        a = far;
        done = Infinity;
        for (let k = stop.to; k < was.length && done === Infinity; k++) {
          const from = was[k].at;
          const meet = from - (ahead(a, from) * 60_000) / (was[k].bpm - cap);
          if (meet >= from - 0.01 && meet <= (was[k + 1]?.at ?? Infinity)) done = Math.max(meet, from);
        }
      }
    }
    put(a, cap);
    i = stop.to - 1;
  }
  return { ...time, segments: out };
}

/**
 * Half or Double: the song's BPM and its recording's tempo together, so that they always say the same. `cant`: the tempo
 * that can't be counted that way; nothing changes.
 */
export function countedOtherwise<T extends RecordingTime>(bpm: number, time: T, by: number): { bpm: number; time: T } | { cant: TempoSegment } {
  const next = Math.round(bpm * by);
  const first = tempoLines(time.segments, time.bar1 ?? 0)[0]?.bpm;
  // Two tempos already: the app says so, with the two ways out.
  if (first == null || !sameBpm(bpm, first)) return { bpm: next, time };
  const scaled = scaledTime(time, by);
  if (!scaled) return { cant: cantCount(time.segments, by)! };
  // One beat a minute apart is two when it is doubled: the recording's is the true one.
  const its = tempoLines(scaled.segments, time.bar1 ?? 0)[0].bpm;
  return { bpm: sameBpm(next, its) ? next : its, time: scaled };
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

/** Why Half or Double did nothing (cantCount). */
export const cantCountText = (cant: TempoSegment & { by: number }, t: T): string =>
  t(cant.by < 1 ? 'At {time} the recording goes at {bpm}: too slow to count it in half. Nothing is changed.' : 'At {time} the recording goes at {bpm}: too fast to count it double. Nothing is changed.', { time: minutes(cant.at), bpm: Math.round(cant.bpm) });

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
