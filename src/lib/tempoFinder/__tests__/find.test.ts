import { describe, expect, it } from 'vitest';
import { tempoLines } from '../../songClock';
import { msForBeats } from '../../tempoMap';
import { findTempo, offeredBeside, tempoOf, type FoundTempo } from '../find';
import { LISTEN_RATE } from '../hear';
import { changesAt, segmentsOf, unslipped } from '../lines';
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

describe('half a beat lost on the way, and found again', () => {
  /** Beats one after the other: so many, so far apart (in beats of 120). */
  const beatsOf = (...parts: [number, number][]) => {
    const out = [500];
    for (const [n, of] of parts) for (let i = 0; i < n; i++) out.push(out[out.length - 1] + 500 * of);
    return out;
  };
  /** Sounds like a beat on the true ones: every 500 ms from 500. */
  const true500 = (b: number[]) => b.filter((ms) => Math.abs(((ms + 250) % 500) - 250) < 60).length / b.length;
  const lines = (b: number[]) => tempoLines(segmentsOf(b)).map((l) => l.bpm);

  it.each<[string, number[]]>([
    ['lost, then won back', beatsOf([80, 1], [12, 1 + 0.5 / 12], [40, 1], [11, 1 - 0.5 / 11], [90, 1])],
    ['lost for good', beatsOf([150, 1], [10, 1.05], [60, 1])],
    ['the wrong one first', beatsOf([40, 1], [10, 1.05], [150, 1]).map((ms) => ms - 250)],
  ])('%s: one tempo, on the beat', (_, slipped) => {
    expect(lines(slipped).length).toBeGreaterThan(1);
    const right = unslipped(slipped, true500);
    expect(lines(right)).toEqual([120]);
    expect(true500(right)).toBe(1);
    expect(right.slice(1).every((b, i) => Math.abs(b - right[i] - 500) < 30)).toBe(true);
  });

  it('what the band does stays: another tempo and back, a slower one, a stop, a bar of 7/8', () => {
    const anything = () => 1;
    for (const b of [
      beatsOf([80, 1], [24, 1.05], [80, 1]),
      beatsOf([80, 1], [10, 1.08], [80, 1]),
      beatsOf([80, 1], [10, 1.05], [80, 1.03]),
      beatsOf([80, 1], [1, 4], [80, 1]),
      beatsOf([80, 1], [1, 1.5], [80, 1]),
      beatsOf([200, 1]),
    ])
      expect(unslipped(b, anything)).toEqual(b);
  });

  it('it goes on on the beat the song was on, however the rest sounds', () => {
    const b = beatsOf([100, 1.02], [40, 1], [10, 1.05], [40, 1]);
    const right = unslipped(b, () => Math.random());
    expect(right.slice(0, 141)).toEqual(b.slice(0, 141));
    expect(right.slice(141).every((ms, i) => Math.abs(ms - right[140] - 500 * (i + 1)) < 30)).toBe(true);
  });
});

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

  it('a loose beat or three at the end are no tempo; a last chorus is, and so is a first verse', () => {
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

  describe('a short ending', () => {
    /** 200 beats at one tempo, then these gaps (ms). */
    const song = (bpm: number, gaps: number[]) => {
      const beats = Array.from({ length: 201 }, (_, i) => 500 + (i * 60_000) / bpm);
      for (const gap of gaps) beats.push(beats[beats.length - 1] + gap);
      return beats;
    };
    const steady = (n: number, bpm: number) => Array<number>(n).fill(60_000 / bpm);
    /** Slower at each beat, down to `to`. */
    const ritardando = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => 60_000 / (from + ((to - from) * (i + 1)) / n));
    const tempos = (beats: number[]) => segmentsOf(beats).map((s) => Math.round(s.bpm));
    /** How far the click of the map is from the furthest beat played at the end (ms). */
    const off = (beats: number[]) => Math.max(...beats.map((ms, i) => Math.abs(msForBeats(segmentsOf(beats), beats[0], i) - ms)));

    it.each([4, 8, 11])('%d beats at a tempo of their own are one, from the beat they start on', (n) => {
      const beats = song(120, steady(n, 80));
      expect(tempos(beats)).toEqual([120, 80]);
      expect(segmentsOf(beats)[1].at).toBeCloseTo(beats[200], 0);
      expect(off(beats)).toBeLessThan(10);
      expect(tempoLines(segmentsOf(beats)).map((l) => l.bpm)).toEqual([120, 80]);
      // Played by hands, and faster too.
      const hands = song(120, steady(n, 132).map((gap, i) => gap + [9, -12, 6, -4][i % 4]));
      expect(tempos(hands)[0]).toBe(120);
      near(tempos(hands).pop()!, 132, 2);
      expect(off(hands)).toBeLessThan(30);
    });

    it('a dozen, heard as three beats on the way and eleven after them, are one too', () => {
      const beats = song(120, steady(12, 100));
      expect(tempos(beats)).toEqual([120, 100]);
      expect(off(beats)).toBeLessThan(10);
    });

    it('fewer than 4 never are', () => {
      expect(tempos(song(120, steady(3, 80)))).toEqual([120]);
    });

    it.each([
      [112, 60, 8],
      [120, 90, 8],
      [72, 50, 6],
      [120, 60, 16],
    ])('a ritardando from %d to %d over %d beats: slower and slower, and the click stays with the band', (from, to, n) => {
      const beats = song(from, ritardando(n, from, to));
      const got = tempos(beats);
      expect(got[0]).toBe(from);
      expect(got.length).toBeGreaterThan(2);
      expect([...got].sort((a, b) => b - a)).toEqual(got);
      near(got[got.length - 1], to, 5);
      expect(off(beats)).toBeLessThan(60);
      const shown = tempoLines(segmentsOf(beats)).map((l) => l.bpm);
      expect(shown.length).toBeLessThanOrEqual(n > 8 ? 5 : 3);
      expect(shown[shown.length - 1]).toBeLessThan(from * 0.9);
    });

    it('beats that only wobble, or are hardly apart, leave the tempo as it was', () => {
      // Over a held chord there is little to hear: gaps as the finder gives them there.
      for (const gaps of [
        [498, 506, 523, 540, 613, 520, 544, 537, 495, 524, 518],
        [467, 475, 455, 460, 465, 500, 509, 489],
        [500, 500, 500, 430],
        [500, 500, 500, 500, 620],
        steady(9, 116),
      ])
        expect(tempos(song(120, gaps)), gaps.join()).toEqual([120]);
    });

    /**
     * How much further off the click is, at the worst beat of the song before its ending, than with no short endings at all:
     * the last tempo that holds for 12 beats, going on (ms; 20, which nobody hears, count as none).
     */
    const bent = (beats: number[], body: number) => {
      const at = changesAt(beats);
      while (at.length > 2 && at[at.length - 1] - at[at.length - 2] < 12) at.pop();
      const k = at.length - 2;
      const map = segmentsOf(beats);
      let worst = 0;
      for (let i = 0; i <= body; i++) {
        const a = at.filter((x, j) => j <= k && x <= i).pop()!;
        const b = at[at.indexOf(a) + 1];
        const without = Math.abs(beats[i] - beats[a] - ((i - a) * (beats[b] - beats[a])) / (b - a));
        worst = Math.max(worst, Math.abs(msForBeats(map, beats[0], i) - beats[i]) - Math.max(20, without));
      }
      return worst;
    };

    it.each<[string, number[]]>([
      ['a stop of 2 s, then 6 beats at 100', [2500, ...steady(6, 100)]],
      ['a stop of 2 s, then slowing down', [2500, ...ritardando(6, 100, 70)]],
      ['a stop of 3 s, then 8 beats at 90', [3500, ...steady(8, 90)]],
      ['8 beats at 90, then 8 at 140', [...steady(8, 90), ...steady(8, 140)]],
      ['4 beats at 90, a stop, 4 more', [...steady(4, 90), 2667, ...steady(4, 90)]],
      ['faster and faster, 120 to 150', ritardando(10, 120, 150)],
    ])('%s: the 200 beats before stay where they were', (_name, gaps) => {
      const beats = song(120, gaps);
      expect(bent(beats, 200)).toBe(0);
      expect(tempos(beats)[0]).toBe(120);
      expect(beats.slice(0, 201).every((ms, i) => Math.abs(msForBeats(segmentsOf(beats), 500, i) - ms) < 10)).toBe(true);
    });

    it('two tempos of a few beats at the end are two', () => {
      expect(tempos(song(120, [...steady(8, 90), ...steady(8, 140)]))).toEqual([120, 90, 140]);
    });

    it('whatever the ending, no beat before it is further off than without it', () => {
      let seed = 11;
      const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const worse: string[] = [];
      for (const by of [0, 10, 18])
        for (const bpm of [60, 90, 120, 150, 180])
          for (const body of [47, 100])
            for (let n = 4; n <= 23; n++)
              for (const ratio of [0.6, 0.93, 1.25]) {
                const to = Math.max(40, bpm * ratio);
                const stop = 60_000 / bpm + 500 + any() * 3500;
                const half = n >> 1;
                const endings = {
                  steady: steady(n, to),
                  bends: ritardando(n, bpm, to),
                  'stop, steady': [stop, ...steady(n, to)],
                  'stop, bends': [stop, ...ritardando(n, bpm, to)],
                  'stop inside': [...steady(half, to), stop, ...steady(n - half, to)],
                  two: [...steady(half, to), ...steady(n - half, bpm * (2 - ratio))],
                };
                for (const [name, gaps] of Object.entries(endings)) {
                  const beats = [500];
                  for (const gap of [...steady(body, bpm), ...gaps]) beats.push(beats[beats.length - 1] + gap);
                  // Played by hands.
                  const ms = bent(beats.map((x) => x + (any() * 2 - 1) * by), body);
                  // 50: the map puts a change at a place smoothed over seven beats.
                  if (ms > 50) worse.push(`${name}, ${n} beats after ${body} at ${bpm}, to ${Math.round(to)}, hands ${by}: ${Math.round(ms)} ms`);
                }
              }
      expect(worse).toEqual([]);
    }, 60_000);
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

describe('the tempos to choose from', () => {
  it('its double is always one of them, or its half, whatever else was heard', () => {
    expect(offeredBeside(62, [77, 155])).toEqual([77, 124]);
    expect(offeredBeside(130, [98, 173])).toEqual([98, 65]);
    expect(offeredBeside(62, [124, 93])).toEqual([124, 93]);
    expect(offeredBeside(62, [])).toEqual([124]);
    expect(offeredBeside(110, [])).toEqual([55, 220]);
  });
});
