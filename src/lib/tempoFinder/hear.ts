/**
 * What the ear has of a recording, 100 times a second: how much louder each part of the sound gets
 * (`all`), the same for the low notes only (`low`: kick, bass), and the sound's color (`color`, 24
 * bands), which says where the chords change. Pure: samples in, numbers out.
 */

/** The recording is listened to at this rate: beats and bass are all under 5 kHz. */
export const LISTEN_RATE = 11025;
export const FPS = 100;
const N = 512;
const BANDS = 32;
export const COLORS = 24;
const LOW_HZ = 130;

export interface Heard {
  all: Float32Array;
  low: Float32Array;
  /** frames × COLORS. */
  color: Float32Array;
  /** Loudness of each frame (0…1 of full scale). */
  level: Float32Array;
  frames: number;
  /** A frame's moment, ms from the start of the file. */
  msOf: (frame: number) => number;
}

const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const SIN = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N));

/** In place, N points. */
function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = re[i];
      re[i] = re[j];
      re[j] = a;
      const b = im[i];
      im[i] = im[j];
      im[j] = b;
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const half = len >> 1;
    const step = N / len;
    for (let i = 0; i < N; i += len)
      for (let k = 0; k < half; k++) {
        const c = COS[k * step];
        const s = SIN[k * step];
        const p = i + k;
        const q = p + half;
        const tr = re[q] * c - im[q] * s;
        const ti = re[q] * s + im[q] * c;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
      }
  }
}

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const hzOf = (m: number) => 700 * (10 ** (m / 2595) - 1);

/** Which bins each of the ear's bands hears, and how much of them. */
function bandsOf(rate: number): { k: Int16Array; v: Float32Array }[] {
  const lo = mel(30);
  const top = mel(Math.min(5000, rate / 2));
  const edge = Array.from({ length: BANDS + 2 }, (_, i) => (hzOf(lo + ((top - lo) * i) / (BANDS + 1)) * N) / rate);
  return Array.from({ length: BANDS }, (_, b) => {
    const k: number[] = [];
    const v: number[] = [];
    for (let x = Math.floor(edge[b]); x <= Math.ceil(edge[b + 2]); x++) {
      const w = Math.min((x - edge[b]) / (edge[b + 1] - edge[b] || 1), (edge[b + 2] - x) / (edge[b + 2] - edge[b + 1] || 1));
      if (w > 0) {
        k.push(x);
        v.push(w);
      }
    }
    return k.length ? { k: Int16Array.from(k), v: Float32Array.from(v) } : { k: Int16Array.of(Math.round(edge[b + 1])), v: Float32Array.of(1) };
  });
}

/** Against what is around it: a quiet verse counts as much as a loud chorus. */
function against(raw: Float32Array): Float32Array {
  const n = raw.length;
  const sum = new Float64Array(n + 1);
  const sq = new Float64Array(n + 1);
  for (let f = 0; f < n; f++) {
    sum[f + 1] = sum[f] + raw[f];
    sq[f + 1] = sq[f] + raw[f] * raw[f];
  }
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const a = Math.max(0, f - FPS / 2);
    const b = Math.min(n, f + FPS / 2);
    const c = Math.max(0, f - 4 * FPS);
    const d = Math.min(n, f + 4 * FPS);
    const near = (sum[b] - sum[a]) / (b - a);
    const wide = (sum[d] - sum[c]) / (d - c);
    const spread = Math.sqrt(Math.max(0, (sq[d] - sq[c]) / (d - c) - wide * wide));
    out[f] = Math.max(0, (raw[f] - near) / (spread + 0.1));
  }
  return out;
}

const LEAD_S = 0.5;

/** N samples from `at`, windowed; what is before the file or after it stays silence. */
function take(x: Float32Array, at: number, window: Float64Array, out: Float64Array) {
  const from = Math.max(0, -at);
  const to = Math.min(N, x.length - at);
  for (let i = from; i < to; i++) out[i] = x[at + i] * window[i];
}

/** Listens in short steps: gives how far it is (0…1) after each, so a screen can move in between. */
export function* hearing(x: Float32Array, rate: number): Generator<number, Heard> {
  const hop = rate / FPS;
  // Half a second of nothing goes before it: a file that opens on the 1 has that beat heard too.
  const lead = Math.round(LEAD_S * rate);
  const frames = x.length < N ? 0 : Math.floor((x.length + lead) / hop);
  const window = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const bands = bandsOf(rate);
  const lows = Math.max(1, bands.filter((b) => (b.k[0] * rate) / N < LOW_HZ).length);
  const all = new Float32Array(frames);
  const low = new Float32Array(frames);
  const level = new Float32Array(frames);
  const color = new Float32Array(frames * COLORS);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let was = new Float32Array(BANDS);
  let before = new Float32Array(BANDS);
  let now = new Float32Array(BANDS);
  // Two frames at a time: one is the real side of the transform, one the imaginary.
  for (let f = 0; f < frames; f += 2) {
    re.fill(0);
    im.fill(0);
    take(x, Math.round(f * hop) - lead, window, re);
    if (f + 1 < frames) take(x, Math.round((f + 1) * hop) - lead, window, im);
    fft(re, im);
    for (let side = 0; side < 2 && f + side < frames; side++) {
      const at = f + side;
      let up = 0;
      let upLow = 0;
      let loud = 0;
      for (let b = 0; b < BANDS; b++) {
        const { k, v } = bands[b];
        let e = 0;
        for (let i = 0; i < k.length; i++) {
          const p = k[i];
          const q = (N - p) % N;
          const r = side ? im[p] + im[q] : re[p] + re[q];
          const m = side ? re[q] - re[p] : im[p] - im[q];
          e += (v[i] * Math.sqrt(r * r + m * m)) / 2;
        }
        now[b] = Math.log1p(10 * e);
        loud += e;
        if (at > 1) {
          const d = Math.max(0, now[b] - before[b]);
          up += d;
          if (b < lows) upLow += d;
        }
        if (b < COLORS) color[at * COLORS + b] = now[b];
      }
      all[at] = up;
      low[at] = upLow / lows;
      level[at] = loud;
      const spare = before;
      before = was;
      was = now;
      now = spare;
    }
    if (f && f % 1000 === 0) yield f / frames;
  }
  return { all: against(all), low: against(low), color, level, frames, msOf: (frame) => (frame * 1000) / FPS + ((N / 2 - lead) / rate) * 1000 };
}
