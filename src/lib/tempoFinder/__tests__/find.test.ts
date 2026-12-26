import { describe, expect, it } from 'vitest';
import { tempoLines } from '../../songClock';
import { msForBeats } from '../../tempoMap';
import { findTempo, tempoOf, type FoundTempo } from '../find';
import { LISTEN_RATE } from '../hear';
import { changesAt, segmentsOf } from '../lines';
import { mastered, Tape } from '../synth.testkit';

const find = (t: Tape | Float32Array, known = {}) => findTempo(t instanceof Tape ? t.x : t, LISTEN_RATE, known) as FoundTempo;
const near = (got: number, want: number, by = 1) => expect(Math.abs(got - want), `${got} for ${want}`).toBeLessThanOrEqual(by);
/** Any way to count it that a musician would accept from the list. */
const offered = (f: FoundTempo, bpm: number) => [f.bpm, ...f.others].some((b) => Math.abs(b - bpm) <= 1);

/** Right; or, when it can't be sure, it says so and the right one is the next to hear. */
const rightOrAsks = (f: FoundTempo, bpm: number) => {
  if (Math.abs(f.bpm - bpm) <= 1) return;
  expect(f.sure).toBe(false);
  near(f.others[0], bpm);
};

describe('findTempo: the tempo of a recording', () => {
  it('a slow song whose eighths beat as hard: never a wrong number said as sure', () => {
    const t = new Tape(60);
    t.play(0.3, { bpm: 68, bars: 16 });
    rightOrAsks(find(mastered(t.x)), 68);
  });

  it.each([92, 117.4, 128, 150])('finds %d BPM in a loud, mastered track', (bpm) => {
    const t = new Tape(60);
    t.play(0.3, { bpm, bars: Math.floor((59 * bpm) / 240) });
    const f = find(mastered(t.x));
    near(f.bpm, bpm, 0.6);
  });

  it('is exact: a minute on, the click is still on the beat', () => {
    const t = new Tape(120);
    t.play(0.2, { bpm: 117.4, bars: 56 });
    const f = find(t);
    for (const beat of [40, 120, 200]) near(msForBeats(f.segments, f.segments[0].at, beat), f.segments[0].at + (beat * 60000) / 117.4, 40);
  });

  it('triplets: the slow beat, not one and a half times it', () => {
    const t = new Tape(80);
    t.play(0.2, { bpm: 62, bars: 20, each: 3 });
    rightOrAsks(find(t), 62);
    near(find(t, { time: '12/8' }).bpm, 62);
  });

  it('a waltz counted in three', () => {
    const t = new Tape(60);
    t.play(0.2, { bpm: 150, bars: 48, inBar: 3 });
    const f = find(t, { time: '3/4' });
    rightOrAsks(f, 150);
  });

  it('knows the BPM the band wrote: the recording is counted their way', () => {
    const t = new Tape(60);
    t.play(0.2, { bpm: 144, bars: 34 });
    const f = find(t, { bpm: 72 });
    near(f.bpm, 72);
    expect(f.sure).toBe(true);
    near(find(t, { bpm: 144 }).bpm, 144);
  });

  it('a BPM that is not the recording’s is not believed', () => {
    const t = new Tape(60);
    t.play(0.2, { bpm: 104, bars: 25 });
    const f = find(t, { bpm: 90 });
    near(f.bpm, 104);
  });

  it('three to hear at most', () => {
    const t = new Tape(60);
    t.play(0.2, { bpm: 62, bars: 15, each: 3 });
    expect(find(t).others.length).toBeLessThanOrEqual(2);
  });

  it('always has the half or the double to hear', () => {
    const t = new Tape(60);
    t.play(0.2, { bpm: 76, bars: 18 });
    const f = find(t);
    expect(offered(f, 76)).toBe(true);
    expect(f.others.length).toBeGreaterThan(0);
  });

  it('hiss, a quiet intro and no drums don’t stop it', () => {
    const t = new Tape(90);
    const e = t.play(0.5, { bpm: 96, bars: 8, drums: false, loud: 0.2 });
    t.play(e, { bpm: 96, bars: 26 });
    t.hiss(0.02);
    near(find(t).bpm, 96, 0.6);
  });

  it('noise and silence have no beat: it says so', () => {
    expect(findTempo(new Tape(30).hiss(0.3).x, LISTEN_RATE)).toBeNull();
    expect(findTempo(new Tape(30).x, LISTEN_RATE)).toBeNull();
    expect(findTempo(new Float32Array(100), LISTEN_RATE)).toBeNull();
  });
});

describe('findTempo: tempo changes', () => {
  it('a steady song is one line, not one per bar', () => {
    const t = new Tape(120);
    t.play(0.2, { bpm: 124, bars: 60 });
    expect(find(t).segments).toHaveLength(1);
  });

  it.each([
    [40, 0.777, 126, 20, 0.82],
    [42, 1.844, 80, 13, 1.13],
    [35, 0.697, 109, 15, 1.26],
  ])('the last hit, that rings, falls a little early or late (%ds): no change', (seconds, from, bpm, bars, late) => {
    const t = new Tape(seconds);
    const end = t.play(from, { bpm, bars });
    t.tone(end, 2, 110, 0.3);
    t.snare(end + (late * 60) / bpm, 0.3);
    const f = find(t);
    expect(f.segments).toHaveLength(1);
    near(f.bpm, bpm, 0.2);
  });

  it('a few beats of their own at the end are no tempo; a last chorus is, and so is a first verse', () => {
    const beats = [500];
    const play = (n: number, gap: number) => {
      for (let i = 0; i < n; i++) beats.push(beats[beats.length - 1] + gap);
    };
    play(60, 500);
    for (const loose of [[430], [600, 640, 700]]) {
      const got = [...beats];
      for (const gap of loose) got.push(got[got.length - 1] + gap);
      expect(segmentsOf(got).map((s) => Math.round(s.bpm))).toEqual([120]);
    }
    play(24, 560);
    expect(tempoLines(segmentsOf(beats)).map((l) => l.bpm)).toEqual([120, 107]);
    expect(tempoLines(segmentsOf(beats.map((ms) => beats[beats.length - 1] - ms).reverse())).map((l) => l.bpm)).toEqual([107, 120]);
  });

  it('a medley: each song’s tempo from where it starts, and the song is called by the first', () => {
    const t = new Tape(110);
    const second = t.play(0.2, { bpm: 104, bars: 18 });
    t.play(second, { bpm: 128, bars: 34 });
    const f = find(t);
    near(f.bpm, 104);
    const change = f.segments.find((s) => Math.abs(s.bpm - 128) < 1);
    expect(change).toBeTruthy();
    near(change!.at, second * 1000, 1500);
    expect(f.segments.length).toBeLessThanOrEqual(5);
  });

  it('a new line begins on a beat: the bars after it stay whole', () => {
    const beats: number[] = [];
    let t = 500;
    for (let i = 0; i < 40; i++, t += 600) beats.push(t);
    for (let i = 0; i < 60; i++, t += 480) beats.push(t);
    expect(changesAt(beats)).toHaveLength(3);
    const s = segmentsOf(beats);
    expect(s.map((x) => Math.round(x.bpm))).toEqual([100, 125]);
    near(msForBeats(s, 500, 70), beats[70], 2);
  });

  it('the song’s BPM: what it has most, or what it starts with when it changes', () => {
    expect(tempoOf([{ at: 0, bpm: 90 }, { at: 3000, bpm: 120 }], 200_000)).toBe(120);
    expect(tempoOf([{ at: 0, bpm: 100 }, { at: 60_000, bpm: 128 }], 200_000)).toBe(100);
  });
});

describe('findTempo: bar 1', () => {
  it('a file that opens on the 1', () => {
    const t = new Tape(60);
    t.play(0, { bpm: 120, bars: 28 });
    near(find(t).bar1.ms, 0, 40);
  });

  it('two notes before the 1: bar 1 is after them', () => {
    const bpm = 100;
    const beat = 60 / bpm;
    const t = new Tape(70);
    const one = 0.3 + 2 * beat;
    t.tone(0.3, beat, 220, 0.25);
    t.tone(0.3 + beat, beat, 247, 0.25);
    t.play(one, { bpm, bars: 27 });
    near(find(t, { time: '4/4' }).bar1.ms, one * 1000, 50);
  });

  it('four sticks in the recording: bar 1 is where the band comes in, and it says there is a count', () => {
    const beat = 60 / 112;
    const t = new Tape(60);
    for (let i = 0; i < 4; i++) t.stick(0.5 + i * beat);
    const one = 0.5 + 4 * beat;
    t.play(one, { bpm: 112, bars: 26 });
    const f = find(t);
    near(f.bar1.ms, one * 1000, 50);
    expect(f.bar1.countIn).toBe(4);
    expect(f.bar1.sure).toBe(true);
  });
});
