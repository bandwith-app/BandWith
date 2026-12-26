/** Music made here for the tests: drums, bass and chords from numbers, never a real recording. */
import { LISTEN_RATE } from './hear';

export interface Bars {
  bpm: number;
  bars: number;
  /** Beats in a bar. */
  inBar?: number;
  /** Little notes in a beat: 2 straight, 3 triplets. */
  each?: 2 | 3;
  drums?: boolean;
  /** Overall level (a quiet intro). */
  loud?: number;
}

const R = LISTEN_RATE;

export class Tape {
  x: Float32Array;
  constructor(seconds: number) {
    this.x = new Float32Array(Math.round(seconds * R));
  }
  private add(at: number, len: number, f: (t: number) => number) {
    const s = Math.round(at * R);
    for (let i = 0; i < len * R; i++) if (s + i >= 0 && s + i < this.x.length) this.x[s + i] += f(i / R);
  }
  private seed = 7;
  noise() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 1073741823.5 - 1;
  }
  kick(at: number, a = 0.8) {
    this.add(at, 0.15, (t) => a * Math.exp(-t * 25) * Math.sin(2 * Math.PI * (55 * t + 6 * (1 - Math.exp(-t * 40)))));
  }
  snare(at: number, a = 0.5) {
    this.add(at, 0.12, (t) => a * Math.exp(-t * 35) * this.noise());
  }
  hat(at: number, a = 0.12) {
    this.add(at, 0.04, (t) => a * Math.exp(-t * 90) * this.noise());
  }
  stick(at: number, a = 0.3) {
    this.add(at, 0.03, (t) => a * Math.exp(-t * 160) * Math.sin(2 * Math.PI * 2200 * t));
  }
  tone(at: number, len: number, hz: number, a: number) {
    this.add(at, len, (t) => a * Math.min(1, t * 200) * Math.exp(-t * 1.5) * (Math.sin(2 * Math.PI * hz * t) + 0.4 * Math.sin(4 * Math.PI * hz * t)));
  }
  /** Plays some bars from `at`; returns where they end (seconds). */
  play(at: number, { bpm, bars, inBar = 4, each = 2, drums = true, loud = 1 }: Bars): number {
    const beat = 60 / bpm;
    const roots = [55, 73.4, 82.4, 61.7];
    for (let b = 0; b < bars; b++) {
      const root = roots[b % 4];
      const s = at + b * inBar * beat;
      for (const k of [2, 2.5, 3]) this.tone(s, inBar * beat, root * k * 2, 0.07 * loud);
      this.tone(s, beat * 1.8, root, 0.3 * loud);
      for (let q = 0; q < inBar; q++) {
        const t = s + q * beat;
        if (q) this.tone(t, beat * 0.8, root * 1.5, 0.14 * loud);
        if (!drums) {
          for (let e = 0; e < each; e++) this.tone(t + (e * beat) / each, beat / each, root * 4 * (1 + e * 0.25), (e ? 0.07 : 0.12) * loud);
          continue;
        }
        if (q % 2 === 0 || inBar === 3) {
          if (q === 0 || inBar !== 3) this.kick(t, 0.8 * loud);
        } else this.snare(t, 0.5 * loud);
        for (let e = 0; e < each; e++) this.hat(t + (e * beat) / each, 0.12 * loud);
      }
    }
    return at + bars * inBar * beat;
  }
  hiss(a: number) {
    for (let i = 0; i < this.x.length; i++) this.x[i] += a * this.noise();
    return this;
  }
}

/** Mastered loud: everything pushed to the top, like a real release. */
export function mastered(x: Float32Array): Float32Array {
  return x.map((v) => Math.tanh(4 * v));
}
