/**
 * The tempo of a file, on bars. Its click where it has one, else the app's own finder (tempoFinder); then each change is
 * put on the bar whose click falls best on what is heard.
 */
import { scaledTime } from '@/lib/songClock';
import { tickMs, type Meter } from '@/lib/meter';
import { msOfTicks } from '@/lib/syncLines';
import { findIn } from '@/lib/tempoFinder/listen';
import type { TempoSegment } from '@/lib/tempoMap';
import { clickSegments, guessDownbeat } from '@/lib/tempoSources';
import { clockOf, temposOf, ticksPerBeat, withTempos, type Tempo, type TempoFrom, type TrackPlan } from './plan';
import { monoOf, type TrackSound } from './sound';

type Timed = Pick<TrackPlan, 'segments' | 'bar1' | 'bpm' | 'marks'>;
type OnBars = Pick<TrackPlan, 'bpm' | 'segments' | 'marks'>;

// ── What is heard: where something starts sounding, about every 5 ms ──

interface Onsets {
  y: Float32Array;
  /** ms from one to the next. */
  step: number;
}
const onsetsIn = new WeakMap<AudioBuffer, Onsets>();

function onsetsOf(s: TrackSound): Onsets {
  const was = onsetsIn.get(s.buffer);
  if (was) return was;
  const x = monoOf(s);
  const size = Math.round(s.buffer.sampleRate / 200);
  const n = Math.floor(x.length / size);
  const energy = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = f * size + 1; i < (f + 1) * size; i++) {
      const d = x[i] - 0.6 * x[i - 1];
      sum += d * d;
    }
    energy[f] = Math.log1p(1000 * Math.sqrt(sum / size));
  }
  const rise = new Float32Array(n);
  for (let f = 2; f < n; f++) rise[f] = Math.max(0, energy[f] - Math.max(energy[f - 1], energy[f - 2]));
  // A little wide: a beat a few ms off still counts.
  const y = new Float32Array(n);
  for (let f = 2; f < n - 2; f++) y[f] = Math.max(rise[f], 0.7 * Math.max(rise[f - 1], rise[f + 1]), 0.35 * Math.max(rise[f - 2], rise[f + 2]));
  const out = { y, step: (size / s.buffer.sampleRate) * 1000 };
  onsetsIn.set(s.buffer, out);
  return out;
}

/** What is heard on every beat from `at` to `to`. */
function heardOn(h: Onsets, at: number, beat: number, to: number): { sum: number; n: number } {
  let sum = 0;
  let n = 0;
  for (let t = at; t < to; t += beat) {
    sum += h.y[Math.round(t / h.step)] ?? 0;
    n++;
  }
  return { sum, n };
}

/** A file made to a click says 76 or 97.3: that near, it is that. */
function roundBpm(x: number): number {
  if (Math.abs(x - Math.round(x)) < 0.06) return Math.round(x);
  if (Math.abs(x * 10 - Math.round(x * 10)) < 0.35) return Math.round(x * 10) / 10;
  return Math.round(x * 100) / 100;
}

interface Try {
  beats: number;
  at: number;
  bpm: number;
  /** The BPM after it. */
  then: number;
  score: number;
  sum: number;
  n: number;
}

/** The same changes, each on its bar and with its exact BPM. Null: played freely, no steady tempo fits it as well. */
export function onBars(s: TrackSound, p: Timed, m: Meter): OnBars | null {
  const tempos = temposOf(p, m);
  const h = onsetsOf(s);
  const perBeat = ticksPerBeat(m);
  const beatMs = (bpm: number) => 60000 / bpm;
  const barMs = (bpm: number) => (beatMs(bpm) * m.num) / perBeat;
  const end = s.ms - 1500;
  /** The BPM near this one that falls best on what is heard. */
  const fit = (at: number, to: number, bpm: number) => {
    const step = 3 / Math.max(4000, to - at);
    let best = { sum: -1, n: 1, bpm };
    for (let r = -0.025; r <= 0.025; r += step) {
      const its = bpm * (1 + r);
      const got = heardOn(h, at, beatMs(its), to);
      if (got.sum / got.n > best.sum / best.n) best = { ...got, bpm: its };
    }
    return best;
  };

  const out: Tempo[] = [];
  let at = p.bar1;
  let tick = 0;
  let bpm = tempos[0].bpm;
  let sum = 0;
  let count = 0;
  const add = (value: number) => {
    bpm = value;
    out.push({ bar: Math.round(tick / m.num), tick, ms: at, bpm, segs: [{ at, bpm }] });
  };
  for (let i = 0; i < tempos.length; i++) {
    const next = tempos[i + 1];
    if (!next) {
      const last = fit(at, end, bpm);
      add(roundBpm(last.bpm));
      sum += last.sum;
      count += last.n;
      break;
    }
    // Each beat it could change on: this tempo up to there, the next one for a few bars after.
    const inBar = Math.round(m.num / perBeat);
    const guess = Math.round((next.ms - at) / beatMs(bpm));
    const stop = Math.min(end, tempos[i + 2]?.ms ?? end);
    let whole: Try | null = null;
    let part: Try | null = null;
    for (let b = Math.max(inBar, guess - 3 * inBar); b <= guess + 3 * inBar; b++) {
      const lead = fit(at, at + (b - 0.5) * beatMs(bpm), bpm);
      const mine = roundBpm(lead.bpm);
      const x = at + b * beatMs(mine);
      if (x > end - 2 * barMs(next.bpm)) break;
      const after = fit(x, Math.max(x + 2 * barMs(next.bpm), Math.min(stop - 2 * barMs(next.bpm), x + 8 * barMs(next.bpm))), next.bpm);
      const before = heardOn(h, at + Math.max(0, b - 8 * inBar) * beatMs(mine), beatMs(mine), x - 5);
      const got: Try = { beats: b, at: x, bpm: mine, then: after.bpm, score: (before.sum + after.sum) / (before.n + after.n), sum: lead.sum, n: lead.n };
      const bars = (tick + b * perBeat) / m.num;
      if (Math.abs(bars - Math.round(bars)) < 0.01) {
        if (!whole || got.score > whole.score + 1e-6) whole = got;
      } else if (!part || got.score > part.score + 1e-6) part = got;
    }
    // On a whole bar, unless what is heard clearly says otherwise.
    const best: Try | null = whole && part ? (part.score > whole.score * 1.04 ? part : whole) : (whole ?? part);
    if (!best) return null;
    add(best.bpm);
    sum += best.sum;
    count += best.n;
    at = best.at;
    tick += best.beats * perBeat;
    bpm = best.then;
  }

  // Steady: nearly every click has its sound right there. Played freely, the sound is somewhere around it: the tempo found stays.
  const steady = withTempos(out, p.bar1, m);
  const clock = clockOf({ ...p, ...steady }, m);
  const around = Math.round(45 / h.step);
  let near = 0;
  for (let k = 0; k < 6000; k++) {
    const x = msOfTicks(k * perBeat, clock);
    if (!(x < end)) break;
    const c = Math.round(x / h.step);
    let top = 0;
    for (let q = c - around; q <= c + around; q++) top = Math.max(top, h.y[q] ?? 0);
    near += top;
  }
  return count && sum >= 0.8 * near ? steady : null;
}

// ── Finding it ──

export interface FoundGrid {
  bpm: number;
  segments: TempoSegment[];
  marks?: number[];
  bar1: number;
  from: TempoFrom;
}
/** What was heard in a file: the tempos it could be counted at, the beats counted in before bar 1. */
export interface Heard {
  sure: boolean;
  tempos: number[];
  countIn: number;
}
/** Kept while the app is open. */
const heardIn = new Map<string, Heard>();
export const heardOf = (file: string): Heard | null => heardIn.get(file) ?? null;

export const sameTempo = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, 0.018 * Math.max(a, b));

/**
 * A click file's accents that can't be counted in this Time: every how many clicks they come. Null: they can, or they
 * aren't clear (two loudnesses well apart, evenly spaced). Only a click says it: in a recording it can't be told.
 */
export function accentClash(levels: number[], time: string): number | null {
  if (levels.length < 12) return null;
  const mid = (Math.max(...levels) + Math.min(...levels)) / 2;
  const loud = levels.flatMap((v, i) => (v > mid ? [i] : []));
  const quietest = Math.min(...loud.map((i) => levels[i]));
  const loudest = Math.max(0, ...levels.filter((v) => v <= mid));
  if (loud.length < 4 || !(quietest > loudest * 1.25)) return null;
  const gaps = loud.slice(1).map((x, i) => x - loud[i]);
  const every = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  if (gaps.filter((g) => g === every).length < gaps.length * 0.9) return null;
  const num = Number(time.split('/')[0]);
  const threes = num % 3 === 0;
  if (every === 3 || every === 6) return threes ? null : every;
  return every === 4 && threes && num !== 12 ? every : null;
}

/** Its own click, read beat by beat. */
/** Whole bars clicked before the music comes in: the count-in, at most two bars. */
function countedIn(s: TrackSound, clicks: number[], from: number, perBar: number): number {
  const x = monoOf(s);
  const rate = s.buffer.sampleRate;
  let peak = 0;
  for (let i = 0; i < x.length; i += 7) peak = Math.max(peak, Math.abs(x[i]));
  let first = 0;
  while (first < x.length && Math.abs(x[first]) < peak * 0.1) first++;
  const ms = (first / rate) * 1000;
  const start = clicks.findIndex((at) => at >= from - 1);
  const n = clicks.filter((at, i) => i >= start && at < ms - 60).length;
  return n === perBar || n === perBar * 2 ? n : 0;
}

function fromClick(s: TrackSound, songBpm: number | null, m: Meter): (FoundGrid & { countIn: number }) | null {
  const c = s.click;
  if (!c) return null;
  const segments = clickSegments(c.at.map((at) => ({ at, level: 1 })), songBpm ?? undefined);
  if (!segments.length) return null;
  const bar1 = guessDownbeat(c.levels.map((level, i) => ({ at: c.at[i], level }))) ?? c.at[0];
  const countIn = countedIn(s, c.at, bar1, Math.round(m.num / ticksPerBeat(m)));
  const one = countIn ? c.at[c.at.findIndex((at) => at >= bar1 - 1) + countIn] : bar1;
  return { bpm: Math.round(segments[0].bpm), segments, bar1: one, from: 'click', countIn };
}

export interface FindGridOpts {
  /** Counted at this tempo: another way to count the same file. */
  as?: number;
  onPart?: (part: number) => void;
  signal?: AbortSignal;
}

/** The file's tempo and bar 1. Never nothing: with no clear beat, the song's own BPM, or 120 to start from. Throws when stopped. */
export async function findGrid(s: TrackSound, file: string, songBpm: number | null, m: Meter, { as, onPart, signal }: FindGridOpts = {}): Promise<FoundGrid> {
  if (!as) {
    const click = fromClick(s, songBpm, m);
    if (click) {
      const { countIn, ...grid } = click;
      heardIn.set(file, { sure: true, tempos: [], countIn });
      return grid;
    }
  }
  // A song with no time signature of its own counts every written note: the file is heard in beats (useFindTempo).
  const notes = m.perTick && m.den > 4 ? (m.compound ? 3 : m.den / 4) : 1;
  const want = as ?? songBpm;
  const found = await findIn({ samples: monoOf(s), sampleRate: s.buffer.sampleRate }, { known: { time: m.time, bpm: want ? want / notes : null }, onPart, signal }).catch((e) => {
    if (signal?.aborted) throw e;
    return null;
  });
  const usable = found && !(as && !sameTempo(found.bpm * notes, as));
  if (!usable) {
    if (!as) heardIn.delete(file);
    const bpm = as ?? songBpm;
    const bar1 = as && found ? found.bar1.ms : 0;
    if (!bpm) return { bpm: 120, segments: [{ at: 0, bpm: 120 }], bar1: 0, from: 'none' };
    return { bpm, segments: [{ at: bar1, bpm }], bar1, from: as ? 'hand' : 'song' };
  }
  const bpm = Math.round(found.bpm * notes);
  const bar1 = Math.max(0, Math.round(found.bar1.ms));
  const time = { segments: found.segments, source: 'audio' as const, bar1: found.bar1.ms };
  // The last notes ringing out are not another tempo.
  const segments = (scaledTime(time, notes) ?? time).segments.filter((x, i) => !i || x.at < s.ms - 5000);
  if (!as) {
    const says = songBpm && !sameTempo(bpm, songBpm) ? [Math.round(songBpm)] : [];
    const others = found.sure ? [] : found.others.map((x) => Math.round(x * notes));
    const tempos = [...new Set([bpm, ...others, ...says])].filter((x) => x >= 30 && x <= 240).slice(0, 4);
    heardIn.set(file, { sure: found.sure && !says.length, tempos, countIn: found.bar1.countIn });
  }
  return { bpm, segments, ...(onBars(s, { bpm, segments, bar1 }, m) ?? {}), bar1, from: 'audio' };
}

/** How long a bar is at the song's tempo, ms. */
export const barLength = (bpm: number, m: Meter) => tickMs(m, bpm) * m.num;
