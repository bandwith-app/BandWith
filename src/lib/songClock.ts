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
import { audioKey, bpmAt, tempoMapFor, TEMPO_MAX_BPM, TEMPO_MIN_BPM, type TempoMap, type TempoSegment, type TempoSource } from './tempoMap';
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
  /** Of those, the ones at its tempo: the others are hidden in it (a stop, an opening finding its feet). */
  own: number[];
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
/** Shorter than anything heard: only startsAsSaid writes one. */
const SPECK_BEATS = 1 / 128;
/** Also counted half or double since. */
const isSpeck = (s: TempoSegment, i: number, all: readonly TempoSegment[]) => {
  const beats = i + 2 < all.length && Number.isInteger(s.at) ? ((all[i + 1].at - s.at) * s.bpm) / 60_000 : 0;
  return [0.25, 0.5, 1, 2, 4].some((by) => Math.abs(beats / by - SPECK_BEATS) < 0.0004);
};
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
  segments.forEach((heard, i) => {
    if (end(i) <= bar1 && segments.length > 1 && i < segments.length - 1) return; // only the count-in is before bar 1
    if (isSpeck(heard, i, segments)) return;
    let s = heard;
    let ms = lasts(segments, i);
    let from = i;
    // The beat a speck was written in: as it was heard.
    if (i && isSpeck(segments[i - 1], i - 1, segments)) {
      const all = ms + s.at - segments[i - 1].at;
      s = { at: segments[i - 1].at, bpm: (s.bpm * ms + segments[i - 1].bpm * (all - ms)) / all };
      ms = all;
      from = i - 1;
    }
    const last = lines[lines.length - 1];
    if (last && sameBpm(last.sum / last.held, s.bpm)) {
      last.to = end(i);
      last.count = i - last.from + 1;
      last.own.push(i);
      last.held += ms;
      last.sum += s.bpm * ms;
    } else lines.push({ at: lines.length ? s.at : Math.max(s.at, 0), to: end(i), bpm: s.bpm, from, count: i - from + 1, own: [i], held: ms, sum: s.bpm * ms });
  });
  // What doesn't last goes to the line before it (the first one: to the one after), and equal neighbors join.
  const kept: typeof lines = [];
  for (const l of lines) {
    const last = kept[kept.length - 1];
    const passing = passes(l) && lines.length > 1;
    const same = !!last && sameBpm(last.sum / last.held, l.sum / l.held);
    if (last && (passing || same)) {
      if (same) last.own.push(...l.own);
      last.to = l.to;
      last.count = l.from + l.count - last.from;
      if (!passing) {
        last.held += l.held;
        last.sum += l.sum;
      }
    } else if (last && (passes(last) || (kept.length === 1 && settling(last, l)))) kept[kept.length - 1] = { ...l, at: last.at, from: last.from, count: l.from + l.count - last.from };
    else kept.push({ ...l });
  }
  return kept.map(({ held, sum, own, ...l }, k) => {
    if (k) return { ...l, own, bpm: Math.round(sum / held) };
    // An opening bit already at the line's tempo is part of it, and so is the count right before it.
    let first = l.from;
    while (first > 0 && sameBpm(segments[first - 1].bpm, sum / held)) first--;
    const opens = segments.flatMap((s, i) => (i >= first && i < own[0] && sameBpm(s.bpm, sum / held) ? [i] : []));
    return { ...l, own: [...opens, ...own], bpm: Math.round(sum / held) };
  });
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
const tenth = (ms: number) => Math.round(ms * 10) / 10;
const thousandth = (bpm: number) => Math.round(bpm * 1000) / 1000;
/**
 * What the list says first is what is counted in, here and on every phone, which read the tempo at bar 1's very moment:
 * where the recording opens on another one (a band finding its feet, a breath), the first line's is written there for a
 * speck of the first beat, and the rest of that beat makes up for it. Every beat stays where it was heard.
 */
export function startsAsSaid(time: RecordingTime): RecordingTime {
  const bar1 = Math.floor(time.bar1 ?? 0);
  const says = (segments: TempoSegment[]) => tempoLines(segments, time.bar1 ?? 0)[0]?.bpm;
  const agrees = (segments: TempoSegment[]) => [bar1, Math.ceil(time.bar1 ?? 0)].every((ms) => Math.round(bpmAt(segments, ms) ?? 0) === says(segments));
  if (!time.segments.length || (agrees(time.segments) && !time.segments.some((s, i, all) => isSpeck(s, i, all) && s.at !== bar1))) return time;
  // Written before, for a bar 1 that was elsewhere: that beat as it was.
  const heard: TempoSegment[] = [];
  for (let i = 0; i < time.segments.length; i++) {
    const s = time.segments[i];
    if (!isSpeck(s, i, time.segments)) {
      if (heard[heard.length - 1]?.bpm !== s.bpm) heard.push(s);
      continue;
    }
    const [rest, then] = time.segments.slice(i + 1, i + 3);
    const bpm = thousandth(((rest.at - s.at) * s.bpm + (then.at - rest.at) * rest.bpm) / (then.at - s.at));
    const its = Math.abs(bpm - then.bpm) < 0.01 ? then.bpm : bpm;
    if (heard[heard.length - 1]?.bpm !== its) heard.push({ at: s.at, bpm: its });
    i++;
  }
  let segments = heard;
  for (let k = 0; k < 3 && !agrees(segments); k++) {
    const bpm = says(segments)!;
    const { beatAt, msAt } = counting(heard, bar1);
    const from = tenth(bar1 + (SPECK_BEATS * 60_000) / bpm);
    const to = tenth(msAt(1));
    const rest = thousandth((beatAt(to) * 60_000 - (from - bar1) * bpm) / (to - from));
    if (!(to > from) || !(rest > 0) || past(rest)) return { ...time, segments: heard };
    segments = [...heard.filter((s) => s.at < bar1), { at: bar1, bpm }, { at: from, bpm: rest }, { at: to, bpm: bpmAt(heard, to)! }, ...heard.filter((s) => s.at > to)];
  }
  return { ...time, segments };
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
  const other = scaledTime(time, by);
  if (!other) return { cant: cantCount(time.segments, by)! };
  const scaled = { ...time, segments: startsAsSaid(other).segments };
  // The recording's number, never the song's doubled: half of an odd one is rounded, and two rounded make two.
  return { bpm: tempoLines(scaled.segments, time.bar1 ?? 0)[0].bpm, time: scaled };
}

/**
 * The map with other tempos under it (`base`, in order): what no line says (a stop, an opening finding its feet, the count
 * before bar 1) stays at its moments. Where the beats before a stop are others now, the tempo there goes on until one of
 * them falls as the stop began: the stop has the beats it had, and the beats after it fall where they did. `typed`: a
 * moment written by hand, that wins over a stop going on there.
 */
function laid(segments: readonly TempoSegment[], lines: readonly TempoLine[], base: readonly TempoSegment[], typed = -1): TempoSegment[] {
  const said = new Set(lines.flatMap((l) => l.own));
  const one = beatIs(segments);
  const was = segments.length ? counting(segments, segments[0].at) : null;
  const out: TempoSegment[] = [];
  const goOn = (from: number, to: number) => {
    const at = base.filter((s) => s.at <= from).pop();
    if (at && from < to && out[out.length - 1]?.bpm !== at.bpm) out.push({ ...at, at: Math.max(at.at, from) });
    out.push(...base.filter((s) => s.at > from && s.at < to));
  };
  let done = -Infinity;
  let cut = false;
  segments.forEach((s, i) => {
    if (said.has(i)) cut = false;
    if (said.has(i) || cut) return;
    const from = s.at;
    const next = segments[i + 1]?.at ?? Infinity;
    cut = from <= typed && typed < next;
    if (cut && from === typed) return;
    const end = cut ? typed : next;
    goOn(done, from);
    let starts = from;
    if (out.length && end < Infinity) {
      const off = counting(out, segments[0].at).beatAt(from) - was!.beatAt(from);
      const ahead = off - Math.round(off);
      const beats = was!.beatAt(end) - was!.beatAt(from);
      const { at, bpm } = out[out.length - 1];
      const after = base.filter((b) => b.at <= end).pop()?.bpm ?? bpm;
      const fits = (x: number) => {
        const its = (s.bpm * (end - from)) / (end - x);
        // Never so near the tempo beside it that it would be taken for part of it, and go with the next change.
        return x > at && x < end && !past(its) && !sameBpm(its, bpm) && !sameBpm(its, after) && (!brief(end - from, beats * one) || brief(end - x, beats * one));
      };
      if (Math.abs(ahead) > 0.001) starts = [ahead, ahead - Math.sign(ahead)].map((x) => from - (x * 60_000) / bpm).find(fits) ?? from;
    }
    out.push(starts === from ? s : { ...s, at: Math.round(starts * 10) / 10, bpm: Math.round(((s.bpm * (end - from)) / (end - starts)) * 1000) / 1000 });
    done = end;
  });
  goOn(done, Infinity);
  return out;
}
/** What is in the map and too short to be a line: from `at`, the segments `from`… (`count` of them). */
export interface ShortChange {
  at: number;
  bpm: number;
  from: number;
  count: number;
}
/** What the click follows and no line says, from bar 1 on, each tempo by itself: with the lines, all there is to hear. */
export function shortChanges(segments: readonly TempoSegment[], lines: readonly TempoLine[], bar1 = 0): ShortChange[] {
  const said = new Set(lines.flatMap((l) => l.own));
  const out: (ShortChange & { ms: number; sum: number })[] = [];
  segments.forEach((s, i) => {
    if (said.has(i) || (segments[i + 1]?.at ?? Infinity) <= bar1) return;
    const ms = Math.max(1, lasts(segments, i));
    const last = out[out.length - 1];
    if (last && last.from + last.count === i && sameBpm(last.sum / last.ms, s.bpm)) Object.assign(last, { count: last.count + 1, ms: last.ms + ms, sum: last.sum + s.bpm * ms });
    else out.push({ at: Math.max(s.at, 0), bpm: s.bpm, from: i, count: 1, ms, sum: s.bpm * ms });
  });
  return out.map(({ ms, sum, ...c }) => ({ ...c, bpm: Math.round(sum / ms) }));
}
/**
 * One of them taken away: the line it is in goes on through it, and every beat after it falls where it did. Where the
 * line's own tempo doesn't end on one, it is a hair faster or slower there, over as many of the line's beats as that
 * takes to be still its tempo: the ones before it first.
 */
export function withoutShort(segments: readonly TempoSegment[], lines: readonly TempoLine[], { from, count }: ShortChange, bar1 = 0): TempoSegment[] {
  const next = segments[from + count];
  if (!next) return segments.slice(0, from);
  const line = lines.find((l) => from >= l.from && from < l.from + l.count) ?? lines[0];
  const said = new Set(line.own);
  const its = segments[line.own.filter((i) => i < from).pop() ?? line.own[0]].bpm;
  let first = from;
  while (said.has(first - 1)) first--;
  let last = from + count;
  while (said.has(last)) last++;
  const { beatAt, msAt } = counting(segments, bar1);
  const starts = Math.max(segments[from].at, bar1);
  const since = Math.min(starts, Math.max(segments[first].at, bar1));
  const before = Math.ceil(beatAt(starts) - beatAt(since) - 1e-6);
  const until = segments[last]?.at ?? Infinity;
  const rows = shortChanges(segments, lines, bar1).length;
  for (let more = 0, to = next.at; more < 200 && (more <= before || (to < until && last > from + count)); more++) {
    const a = !more ? starts : more < before ? tenth(msAt(beatAt(starts) - more)) : since;
    if (more > before) to = Math.min(until, tenth(msAt(beatAt(next.at) + more - before)));
    const beats = beatAt(to) - beatAt(a);
    const bpm = thousandth(((beats + Math.round((its * (to - a)) / 60_000 - beats)) * 60_000) / (to - a));
    if (Math.abs(bpm / its - 1) > 0.04 || past(bpm)) continue;
    const at = a === starts ? segments[from].at : a;
    const out = [...segments.filter((s) => s.at < at), { at, bpm }, { at: to, bpm: bpmAt([...segments], to)! }, ...segments.filter((s) => s.at > to)];
    const mine = out.findIndex((s) => s.at === at);
    const now = tempoLines(out, bar1);
    if (now.length <= lines.length && now.some((l) => l.own.includes(mine)) && shortChanges(out, now, bar1).length < rows) return out.filter((s, i) => !i || s.bpm !== out[i - 1].bpm);
  }
  // No room for it in the line: it only goes.
  const goesOn = said.has(from - 1);
  return [...segments.slice(0, from), ...(goesOn ? [] : [{ ...next, at: segments[from].at }]), ...segments.slice(from + count + (goesOn ? 0 : 1))];
}
/** The segments those lines say, without what is hidden in them. */
const saidBy = (segments: readonly TempoSegment[], lines: readonly TempoLine[]) => lines.flatMap((l) => l.own.map((i) => segments[i]));

/** The line `i` changed by hand: another tempo, or from another moment. The others, and what is hidden in it, stay as they are. */
export function withLine(segments: readonly TempoSegment[], lines: readonly TempoLine[], i: number, to: { at?: number; bpm?: number }): TempoSegment[] {
  const at = to.at ?? lines[i].at;
  const mine = to.bpm != null ? [{ at, bpm: to.bpm }] : saidBy(segments, [lines[i]]).map((s, k) => (k || to.at == null ? s : { ...s, at })).filter((s, k) => !k || s.at > at);
  return laid(segments, lines, [...saidBy(segments, lines.slice(0, i)).filter((s) => s.at < at), ...mine, ...saidBy(segments, lines.slice(i + 1)).filter((s) => s.at > at)], to.at);
}

/** A change taken away: the tempo before it goes on. */
export const withoutLine = (segments: readonly TempoSegment[], lines: readonly TempoLine[], i: number): TempoSegment[] => laid(segments, lines, saidBy(segments, lines.filter((_, k) => k !== i)));

/** A new change by hand, from `at` to the next line. `bpm`: the song's, before it where it has no tempo written yet. */
export function withChange(segments: readonly TempoSegment[], lines: readonly TempoLine[], songBpm: number, at: number, bpm: number): TempoSegment[] {
  const before = segments.length ? saidBy(segments, lines).filter((s) => s.at < at) : at > 0 ? [{ at: 0, bpm: songBpm }] : [];
  return laid(segments, lines, [...before, { at, bpm }, ...saidBy(segments, lines.filter((l) => l.at > at))], at);
}

/**
 * A tempo written by hand from `at`, so near the one before it, or after it, that the list and the ear take the two for
 * one. `beside`: the lines there before and after it, also past a stop.
 */
export function joins(segments: readonly TempoSegment[], bar1: number, at: number, bpm: number, beside: { before?: number; after?: number }): 'before' | 'after' | null {
  const i = segments.findIndex((s) => s.at >= at && s.bpm === bpm);
  const own = tempoLines(segments, bar1).find((l) => l.own.includes(i))?.own ?? [];
  const joined = (next: number, line: number | undefined, some: boolean) => own.includes(next) || (some && line != null && sameBpm(line, bpm));
  return joined(i - 1, beside.before, own[0] < i) ? 'before' : joined(i + 1, beside.after, own[own.length - 1] > i) ? 'after' : null;
}
/** How many BPM more or less than `bpm` make a change of its own. `near`: whether that tempo would still be taken for it. */
export function leastChange(bpm: number, near: (bpm: number) => boolean): number {
  let n = 1;
  while (n < 20 && (near(bpm + n) || near(bpm - n))) n++;
  return n;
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
