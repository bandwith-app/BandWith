/**
 * "Find the tempo": from a recording's sound to what a musician needs to know about it. The tempo most
 * of it has, where it really changes, every beat, where bar 1 is, and how sure all that is: when it could
 * be counted another way it says so, with the other tempos to hear.
 *
 * What the song already says helps: its time signature, a BPM someone typed, a count-in in the track.
 *
 * Pure: samples in, numbers out (worker.ts runs it off the screen's thread).
 */
import { detectBar1 } from '../trackBar1';
import type { TempoSegment } from '../tempoMap';
import { alongPath, LEAN, likeBeats, onTheBeat, placeBeats, returns, tempoPath, TEMPOS, type Lean } from './beats';
import { COLORS, FPS, hearing, type Heard } from './hear';
import { segmentsOf, unslipped } from './lines';

export interface Known {
  /** The song's own time signature ("4/4", "6/8"…); null: not said. */
  time?: string | null;
  /** The BPM already on the song. */
  bpm?: number | null;
}

export interface FoundTempo {
  /** The song's tempo, or the one it starts with when it changes; counted like the app does (the dotted beat in 6/8). */
  bpm: number;
  /** The tempo most of it goes at, as heard, where `bpm` is its first line's (listen.ts): what the finder is asked with. */
  heard?: number;
  /** False: it can be counted another way (`others`), the ear decides. */
  sure: boolean;
  /** Other tempos it could be, the likely one first: half, double… */
  others: number[];
  /** Every beat, ms into the file. */
  beats: number[];
  /** The same as lines of one tempo each (tempoMap.ts), the first from the first beat. */
  segments: TempoSegment[];
  bar1: {
    ms: number;
    /** True only when a count-in says it. Which beat of the bar comes first is always for the ear to confirm. */
    sure: boolean;
    /** Beats counted in the recording before the band comes in; 0: none heard. */
    countIn: number;
  };
}

/** Beats in a bar as the app counts them: 6/8 is two, 12/8 four. */
export function beatsInBar(time: string | null | undefined): number {
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(time ?? '');
  if (!m) return 4;
  const n = Number(m[1]);
  return Number(m[2]) >= 8 && n > 3 && n % 3 === 0 ? n / 3 : Math.max(1, n);
}

function feelOf(time: string | null | undefined): Lean['feel'] {
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(time ?? '');
  if (!m) return undefined;
  if (Number(m[2]) >= 8 && Number(m[1]) % 3 === 0) return 'triplets';
  return m[1] === '3' ? 'waltz' : undefined;
}

/** A song that changes is called by the tempo it starts with, the one counted in: the first that lasts this long. */
const LASTS_MS = 12_000;

/** The song's BPM from its lines: the one it has, or the one it starts with when it changes. */
export function tempoOf(segments: TempoSegment[], end: number): number {
  const long = segments.map((s, i) => ({ bpm: s.bpm, ms: Math.max(0, (segments[i + 1]?.at ?? end) - s.at) }));
  const together = (bpm: number) => long.filter((x) => Math.abs(Math.log(x.bpm / bpm)) < 0.03);
  const total = long.reduce((n, x) => n + x.ms, 0);
  const steady = long.find((x) => together(x.bpm).reduce((n, y) => n + y.ms, 0) > 0.8 * total);
  const near = steady ? together(steady.bpm) : together((long.find((x) => x.ms >= LASTS_MS) ?? long[0])?.bpm ?? 0);
  return near.length ? near.reduce((n, x) => (x.ms > n.ms ? x : n)).bpm : 0;
}

const same = (a: number, b: number, tol = 0.04) => Math.abs(Math.log(a / b)) < tol;

/** The tempo most of a path has. */
function mainOf(path: number[]): number {
  const n = new Map<number, number>();
  for (const i of path) for (let k = i - 3; k <= i + 3; k++) n.set(k, (n.get(k) ?? 0) + 1);
  return TEMPOS[Math.max(0, Math.min(TEMPOS.length - 1, [...n].sort((a, b) => b[1] - a[1])[0][0]))];
}

/** Under this, what is heard doesn't come back in time: rain, a speech, a held chord. */
const NO_BEAT = 0.12;

/** Null: no music with a beat in it. In steps, each with how far it is (0…1): worker.ts runs them in a row, listen.ts between two frames. */
export function* finding(samples: Float32Array, rate: number, known: Known = {}): Generator<number, FoundTempo | null> {
  const hears = hearing(samples, rate);
  let step = hears.next();
  while (!step.done) {
    yield step.value * 0.6;
    step = hears.next();
  }
  const h = step.value;
  if (h.frames < 4 * FPS) return null;
  const curves = returns(h.all);
  yield 0.7;
  const feel = feelOf(known.time);
  const lean: Lean = { ...LEAN, feel };
  let path = tempoPath(curves, lean);
  const free = mainOf(path);
  const typed = known.bpm && known.bpm > 0 ? known.bpm : null;
  let agrees = false;
  if (typed) {
    const along = tempoPath(curves, { center: typed, width: 0.35, feel });
    const heard = mainOf(along);
    agrees = same(heard, typed);
    // The recording at the tempo the band wrote, or that one counted double or half: theirs is the way to count it.
    if (agrees) path = along;
  }
  yield 0.75;
  if (clearness(curves, path) < NO_BEAT) return null;
  const MS = 1000 / FPS;
  const at = unslipped(onTheBeat(h.all, placeBeats(h.all, alongPath(path)).at).map((f) => f * MS), (b) => likeBeats(h.all, b.map((ms) => ms / MS))).map((ms) => ms / MS);
  yield 0.9;
  const beats = at.map((f) => Math.round(h.msOf(f) * 10) / 10).filter((ms) => ms >= -40).map((ms) => Math.max(0, ms));
  if (beats.length < 8) return null;
  const segments = segmentsOf(beats);
  const bpm = tempoOf(segments, beats[beats.length - 1]);
  // The same answer whether slow or fast songs are expected: it is in the music, not in the habit.
  const other = agrees ? [] : [{ center: 100 }, { center: 140 }, { center: LEAN.center, plain: true }].map((l) => mainOf(tempoPath(curves, { ...l, width: 0.8, feel })));
  // Another count that comes back as much as this one: a beat and a half, or a slower beat that is even stronger.
  const own = strength(curves, bpm);
  const rivals = agrees ? [] : [bpm * 1.5, bpm / 1.5].filter((x) => x >= 45 && x <= 210 && strength(curves, x) > own);
  if (!agrees && bpm > 100 && strength(curves, bpm / 2) > own + 0.08) rivals.push(bpm / 2);
  const sure = agrees || (!rivals.length && other.every((o) => same(o, free)));
  const others = offeredBeside(bpm, [...rivals, ...other.filter((o) => !same(o, bpm)).map((o) => nearestRatio(o, bpm))]);
  const bar1 = findBar1(h, at.slice(at.length - beats.length), beats, beatsInBar(known.time), samples, rate, bpm);
  return { bpm, sure, others, beats, segments, bar1 };
}

/** At most two: with the one found, three to hear. One is always its half or its double, the slip a tempo is taken with most. */
export function offeredBeside(bpm: number, heard: number[]): number[] {
  const twin = bpm > 100 ? bpm / 2 : bpm * 2;
  const [one, two, ...more] = [...heard, twin, bpm > 100 ? bpm * 2 : bpm / 2].filter((x, i, all) => x >= 40 && x <= 240 && all.findIndex((y) => same(x, y)) === i);
  return [one, more.some((x) => same(x, twin)) ? twin : two].filter((x) => x != null);
}

/** All the steps at once. */
export function findTempo(samples: Float32Array, rate: number, known?: Known): FoundTempo | null {
  const steps = finding(samples, rate, known);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** Another way to count the same beats: exactly half, double, 3 to 2… of what was measured. */
function nearestRatio(o: number, bpm: number): number {
  for (const k of [2, 0.5, 1.5, 2 / 3, 3, 1 / 3]) if (same(o, bpm * k, 0.06)) return bpm * k;
  return o;
}

/** How much this tempo comes back, the whole song long (0…1). */
function strength(curves: Float64Array[], bpm: number): number {
  const p = Math.round((60 * FPS) / bpm);
  let v = 0;
  for (const c of curves) v += Math.max(c[p - 1] ?? 0, c[p] ?? 0, c[p + 1] ?? 0);
  return v / Math.max(1, curves.length);
}

/** How much the beat comes back along the path (0…1). */
export function clearness(curves: Float64Array[], path: number[]): number {
  let v = 0;
  curves.forEach((c, w) => {
    const p = (60 * FPS) / TEMPOS[path[w]];
    const usual = Float64Array.from(c.subarray(30)).sort()[(c.length - 30) >> 1];
    v += Math.max(c[Math.round(p)], c[Math.round(2 * p)] ?? 0, c[Math.round(4 * p)] ?? 0) - usual;
  });
  return v / Math.max(1, curves.length);
}

/** Bars believed: the first ones count most (a medley may turn a bar round later on). */
const FADE_BARS = 16;

/**
 * Bar 1. Chords change and the bass lands on the 1: over the song's first bars, which beat of the bar
 * does that most? A recording mostly opens on a 1, so its first beat has a head start. A count-in heard
 * before the band puts bar 1 where the band comes in.
 */
function findBar1(h: Heard, at: number[], beats: number[], inBar: number, samples: Float32Array, rate: number, bpm: number): FoundTempo['bar1'] {
  const counted = detectBar1(samples, rate, { bpm });
  if (counted?.kind === 'count-in' && counted.confidence === 'high' && counted.hits.length >= Math.min(3, inBar)) {
    const near = beats.reduce((a, b) => (Math.abs(b - counted.ms) < Math.abs(a - counted.ms) ? b : a));
    return { ms: Math.abs(near - counted.ms) < 100 ? near : counted.ms, sure: true, countIn: Math.round((counted.ms - counted.hits[0]) / (60000 / bpm)) };
  }
  if (inBar < 2) return { ms: beats[0], sure: false, countIn: 0 };
  const n = Math.min(at.length, 64 * inBar);
  const chord = new Float64Array(n);
  const low = new Float64Array(n);
  const all = new Float64Array(n);
  let was: Float64Array | null = null;
  for (let i = 0; i < n; i++) {
    const c = colorOf(h, at[i], at[i + 1] ?? at[i] + 30);
    chord[i] = was ? Math.sqrt(apart(was, c)) : 0;
    was = c;
    low[i] = peak(h.low, at[i]);
    all[i] = peak(h.all, at[i]);
  }
  for (const v of [chord, low, all]) level(v);
  const score = new Array<number>(inBar).fill(0);
  let weight = 0;
  for (let i = 0; i < n; i++) {
    const g = Math.exp(-i / inBar / FADE_BARS);
    weight += g / inBar;
    score[i % inBar] += g * (chord[i] + 0.3 * low[i] + 0.3 * all[i]);
  }
  for (let k = 0; k < inBar; k++) score[k] /= weight;
  score[0] += 0.6;
  return { ms: beats[score.indexOf(Math.max(...score))], sure: false, countIn: 0 };
}

function colorOf(h: Heard, from: number, to: number): Float64Array {
  const a = Math.max(0, Math.round(from));
  const b = Math.max(a + 1, Math.min(h.frames, Math.round(to)));
  const c = new Float64Array(COLORS);
  for (let f = a; f < b; f++) for (let k = 0; k < COLORS; k++) c[k] += h.color[f * COLORS + k] ?? 0;
  return c;
}

/** How different two sounds are (0 the same, 1 nothing in common), loudness left out. */
function apart(a: Float64Array, b: Float64Array): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let k = 0; k < COLORS; k++) {
    ab += a[k] * b[k];
    aa += a[k] * a[k];
    bb += b[k] * b[k];
  }
  return aa && bb ? Math.max(0, 1 - ab / Math.sqrt(aa * bb)) : 0;
}

const peak = (o: Float32Array, at: number) => {
  const f = Math.round(at);
  let v = 0;
  for (let d = -2; d <= 2; d++) v = Math.max(v, o[f + d] ?? 0);
  return v;
};

/** In place: how far from the usual, in usual steps. */
function level(v: Float64Array) {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const spread = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) || 1;
  for (let i = 0; i < v.length; i++) v[i] = (v[i] - mean) / spread;
}
