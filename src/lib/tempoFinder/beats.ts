/**
 * The beats of a recording: its tempo along the song, then each beat on the sound.
 *
 * 1. In windows of 10 s, how well every tempo from 45 to 210 explains what is heard (it comes back
 *    after 1, 2, 3 and 4 beats).
 * 2. The path of tempos through the windows: it moves little by little, and jumps only when that is
 *    clearly better (a medley, a new section).
 * 3. The beats, one after the other along that tempo, each on a sound that starts.
 *
 * Pure: no React, no audio.
 */
import { FPS, type Heard } from './hear';

const LO = 45;
const HI = 210;
const STEPS = 300;
export const TEMPOS = Float64Array.from({ length: STEPS }, (_, i) => LO * (HI / LO) ** (i / (STEPS - 1)));
const WINDOW = 10 * FPS;
const HOP = 2 * FPS;
/** The longest wait looked at: four beats of the slowest tempo. */
const LAGS = Math.ceil((4 * 60 * FPS) / LO) + 2;

export interface Lean {
  /** Tempos near this one are a little more likely… */
  center: number;
  /** …within this many octaves. */
  width: number;
  /** What the song's time signature says: beats of three little ones (6/8, 12/8), or bars of three beats (3/4). */
  feel?: 'triplets' | 'waltz';
  /** Without the two rules that tell a beat from a beat and a half: when they are all that decides, it isn't sure. */
  plain?: boolean;
}
export const LEAN: Lean = { center: 115, width: 0.9 };

/** How much what is heard comes back after each wait (0…1), one curve per window. */
export function returns(o: Float32Array): Float64Array[] {
  const out: Float64Array[] = [];
  for (let s = 0; s === 0 || s + WINDOW <= o.length; s += HOP) {
    const e = Math.min(o.length, s + WINDOW);
    const curve = new Float64Array(LAGS + 1);
    let zero = 0;
    for (let f = s; f < e; f++) zero += o[f] * o[f];
    for (let lag = 10; lag <= Math.min(LAGS, e - s - 10); lag++) {
      let v = 0;
      for (let f = s + lag; f < e; f++) v += o[f] * o[f - lag];
      curve[lag] = v / (zero * (1 - lag / (e - s)) + 1e-9);
    }
    out.push(curve);
  }
  return out;
}

const read = (curve: Float64Array, lag: number) => {
  const i = Math.floor(lag);
  return i + 1 > LAGS ? 0 : curve[i] + (curve[i + 1] - curve[i]) * (lag - i);
};

/** How well a tempo explains a window. */
function explains(curve: Float64Array, bpm: number, lean: Lean): number {
  const p = (60 * FPS) / bpm;
  const one = read(curve, p);
  let v = one + 0.5 * read(curve, 2 * p) + 0.3 * read(curve, 3 * p) + 0.4 * read(curve, 4 * p);
  if (!lean.plain) {
    // Songs in triplets: two of the three little beats look like a beat. The real one, a half longer, comes
    // back much more, and the half of the false one doesn't.
    v -= 5 * Math.max(0, read(curve, 1.5 * p) - Math.max(one, read(curve, p / 2)) - 0.05);
    // And the other way round: a beat and a half taken for a beat, when the beat itself comes back more.
    v -= 2 * Math.max(0, read(curve, (2 * p) / 3) - one - 0.05);
  }
  if (lean.feel === 'triplets') v += 0.5 * (Math.max(read(curve, p / 3), read(curve, (2 * p) / 3)) - read(curve, p / 2));
  if (lean.feel === 'waltz') v += read(curve, 3 * p) - read(curve, 1.5 * p);
  return Math.max(0, v) * Math.exp(-0.5 * (Math.log2(bpm / lean.center) / lean.width) ** 2);
}

/** The tempo along the song (an index in TEMPOS per window). */
function pathOf(curves: Float64Array[], lean: Lean): number[] {
  const JUMP = 2;
  const NEAR = 4;
  const seen = curves.map((curve) => {
    const s = Float64Array.from(TEMPOS, (bpm) => explains(curve, bpm, lean));
    const top = Math.max(1e-9, ...s);
    return s.map((x) => x / top);
  });
  let v = seen[0].slice();
  const from: Int16Array[] = [];
  for (let w = 1; w < seen.length; w++) {
    const next = new Float64Array(STEPS);
    const back = new Int16Array(STEPS);
    let top = 0;
    for (let i = 1; i < STEPS; i++) if (v[i] > v[top]) top = i;
    for (let i = 0; i < STEPS; i++) {
      let best = v[top] - JUMP;
      let k = top;
      for (let j = Math.max(0, i - NEAR); j <= Math.min(STEPS - 1, i + NEAR); j++) {
        const q = v[j] - 0.03 * Math.abs(i - j);
        if (q > best) {
          best = q;
          k = j;
        }
      }
      next[i] = best + seen[w][i];
      back[i] = k;
    }
    from.push(back);
    v = next;
  }
  let at = 0;
  for (let i = 1; i < STEPS; i++) if (v[i] > v[at]) at = i;
  const path = new Array<number>(seen.length);
  for (let w = seen.length - 1; w >= 0; w--) {
    path[w] = at;
    if (w) at = from[w - 1][at];
  }
  return path;
}

/**
 * The tempo along the song, listened to twice: the second time knowing what most of it is, so a verse
 * with little to count on isn't heard at half the tempo of the rest.
 */
export function tempoPath(curves: Float64Array[], lean: Lean = LEAN): number[] {
  const first = pathOf(curves, lean);
  const most = new Map<number, number>();
  for (const i of first) most.set(Math.round(i / 3), (most.get(Math.round(i / 3)) ?? 0) + 1);
  const top = [...most].sort((a, b) => b[1] - a[1])[0][0] * 3;
  return pathOf(curves, { ...lean, center: TEMPOS[Math.min(STEPS - 1, top)], width: Math.min(lean.width, 0.6) });
}

/** Each beat on the sound, along `tempoAt` (BPM at a frame): frames, finer than one. */
export function placeBeats(o: Float32Array, tempoAt: (frame: number) => number): { at: number[]; on: Float32Array } {
  const n = o.length;
  const on = new Float32Array(n);
  for (let f = 0; f < n; f++) on[f] = (o[f] + 0.6 * ((o[f - 1] ?? 0) + (o[f + 1] ?? 0)) + 0.2 * ((o[f - 2] ?? 0) + (o[f + 2] ?? 0))) / 2.6;
  const STIFF = 100;
  const score = new Float64Array(n);
  const prev = new Int32Array(n).fill(-1);
  for (let f = 0; f < n; f++) {
    const p = (60 * FPS) / tempoAt(f);
    let best = 0;
    let k = -1;
    for (let g = Math.max(0, Math.round(f - 1.6 * p)); g <= f - 0.6 * p; g++) {
      const off = Math.log((f - g) / p);
      const q = score[g] - STIFF * off * off;
      if (q > best) {
        best = q;
        k = g;
      }
    }
    score[f] = on[f] + best;
    prev[f] = k;
  }
  let end = n - 1;
  for (let f = Math.max(0, n - 2 * FPS); f < n; f++) if (score[f] > score[end]) end = f;
  const at: number[] = [];
  for (let f = end; f >= 0; f = prev[f]) {
    const a = on[f - 1] ?? 0;
    const b = on[f];
    const d = on[f + 1] ?? 0;
    const bend = a - 2 * b + d;
    at.push(f + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - d)) / bend)) : 0));
    if (prev[f] < 0) break;
  }
  return { at: at.reverse(), on };
}

/** Where the beat may really be, in twelfths of it, when what was taken for it is what falls between. */
const PLACES = [0, 4, 6, 8];
const TWELFTHS = 12;

/** How much each twelfth of what is between two beats sounds like a beat: by itself, and by the little notes around it. */
function likeABeat(o: Float32Array, from: number, len: number) {
  const e = Array.from({ length: TWELFTHS }, (_, k) => {
    const f = Math.round(from + (len * k) / TWELFTHS);
    let v = 0;
    for (let d = -2; d <= 2; d++) v = Math.max(v, o[f + d] ?? 0);
    return v;
  });
  const of = (k: number) => e[((k % TWELFTHS) + TWELFTHS) % TWELFTHS];
  return (s: number) => of(s) + BEFORE * (of(s + 9) + of(s + 8) - of(s + 3) - of(s + 4));
}
/** …and all of these beats, each on average. */
export const likeBeats = (o: Float32Array, beats: number[]): number => beats.slice(1).reduce((n, b, i) => n + likeABeat(o, beats[i], b - beats[i])(0), 0) / Math.max(1, beats.length - 1);

/**
 * On the beat, or on what falls between? A bass on the beat and a louder chord after it (a polka), a
 * reggaeton, a shuffle: the sound alone doesn't say. The little notes do: they come just before a beat
 * (its "a", the last of three) far more than just after it. Decided along the song, changing only for a reason.
 */
export function onTheBeat(o: Float32Array, beats: number[]): number[] {
  if (beats.length < 9) return beats;
  const says = beats.slice(1).map((b, i) => {
    const like = likeABeat(o, beats[i], b - beats[i]);
    return PLACES.map((s) => like(s) - (s ? DOUBT : 0));
  });
  let v = PLACES.map((s) => (s ? -STAY : 0));
  const from: number[][] = [];
  for (const row of says) {
    const top = v.indexOf(Math.max(...v));
    from.push(PLACES.map((_, k) => (v[top] - STAY > v[k] ? top : k)));
    v = PLACES.map((_, k) => Math.max(v[k], v[top] - STAY) + row[k]);
  }
  let k = v.indexOf(Math.max(...v));
  const at = new Array<number>(says.length);
  for (let i = says.length - 1; i >= 0; i--) {
    at[i] = PLACES[k];
    k = from[i][k];
  }
  if (at.every((s) => s === 0)) return beats;
  const out: number[] = [];
  at.forEach((s, i) => {
    const len = beats[i + 1] - beats[i];
    // The nearest of its own places: two thirds after a beat is one third before the next.
    const f = beats[i] + (len * (s > 6 ? s - TWELFTHS : s)) / TWELFTHS;
    if (f >= 0 && (!out.length || f - out[out.length - 1] > len * 0.5)) out.push(f);
  });
  return out;
}
const BEFORE = 0.6;
/** How much more another place must say, over the song, to be believed. */
const STAY = 50;
/** …and at each beat: what was heard first is believed when they are about the same. */
const DOUBT = 0.3;

/** The BPM at a frame, from a path. */
export const alongPath = (path: number[]) => (frame: number) => TEMPOS[path[Math.max(0, Math.min(path.length - 1, Math.round((frame - WINDOW / 2) / HOP)))]];

export type { Heard };
