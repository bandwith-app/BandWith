// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { songMeter } from '@/lib/meter';
import { accentClash, findGrid, heardOf } from './grid';
import { playsInLive } from './live';
import { liveLines } from '@/lib/lineTiming';
import { mixOf } from './mix';
import type { TrackPlan } from './plan';
import type { TrackSound } from './sound';
import { planTimeline } from './timeline';

// The key engine has its own tests (keyChange) and needs a worker: here it gives back the music side.
vi.mock('@/lib/keyChange', () => ({
  KeyChangeError: class extends Error {},
  pitched: async (b: AudioBuffer, _semitones: number, only?: number) => (only != null ? [b.getChannelData(only)] : [b.getChannelData(0), b.getChannelData(1)]),
}));

const RATE = 22050;
const meter = songMeter({ timeSignature: '4/4', chart: null });
const burst = (x: Float32Array, at: number, hz: number) => {
  for (let i = 0; i < 0.03 * RATE; i++) x[Math.round(at * RATE) + i] = 0.6 * Math.sin((2 * Math.PI * hz * i) / RATE);
};
/** One bar clicked at 120, then eight bars of music with the click going on. */
function withClick(): TrackSound {
  const n = 19 * RATE;
  const music = new Float32Array(n);
  const click = new Float32Array(n);
  const at: number[] = [];
  for (let k = 0; k < 36; k++) {
    const t = 0.5 + k * 0.5;
    at.push(t * 1000);
    burst(click, t, 1200);
    if (k >= 4) burst(music, t, 220);
  }
  const channels = [music, click];
  const buffer = { sampleRate: RATE, length: n, numberOfChannels: 2, duration: n / RATE, getChannelData: (c: number) => channels[c] } as unknown as AudioBuffer;
  return { buffer, ms: 19000, stereo: true, peaks: new Float32Array(0), click: { side: 'right', at, levels: at.map(() => 1) } };
}

describe('a backing track with its own click', () => {
  it('puts bar 1 where the music comes in, after the counted bar', async () => {
    const got = await findGrid(withClick(), 'walk-count', null, meter);
    expect(got.bar1).toBeCloseTo(2500, -1);
    expect(heardOf('walk-count')?.countIn).toBe(4);
  });

  it('keeps its click on its side when the key changes', async () => {
    const sound = withClick();
    const wav = await mixOf(sound, { plan: null, shift: -2, meter, split: false });
    const out = new Int16Array(await wav.arrayBuffer(), 44);
    const click = sound.buffer.getChannelData(1);
    // The count: nothing on the music side, the click as it was on the other.
    const i = Math.round(0.501 * RATE);
    expect(out[i * 2]).toBe(0);
    expect(out[i * 2 + 1]).toBe(Math.trunc(click[i] * 32767));
  });
});

describe('“Click on the right” on a file with its own click', () => {
  it('keeps that click, count and all; the music is on the left', async () => {
    const sound = withClick();
    // The file's click on the left this time: it moves to the right.
    const [music, click] = [sound.buffer.getChannelData(0), sound.buffer.getChannelData(1)];
    const flipped = { ...sound, buffer: { ...sound.buffer, getChannelData: (c: number) => (c ? music : click) } as AudioBuffer, click: { ...sound.click!, side: 'left' as const } };
    const plan = { bpm: 120, segments: [], bar1: 2500, track: 1, click: 1, ok: { grid: true } } as unknown as TrackPlan;
    for (const its of [sound, flipped]) {
      const out = new Int16Array(await (await mixOf(its, { plan, shift: 0, meter, split: true })).arrayBuffer(), 44);
      // The first counted beat, before bar 1.
      const i = Math.round(0.501 * RATE);
      expect(out[i * 2]).toBe(0);
      expect(out[i * 2 + 1]).toBe(Math.trunc(click[i] * 32767));
      // The music, on the left only.
      const m = Math.round(2.501 * RATE);
      expect(out[m * 2]).toBe(Math.trunc(music[m] * 32767));
    }
  });
});

describe('a part played again with no words of its own', () => {
  const lyrics = '[Verse 1]\nPaper light\n[Chorus]\nCarry it over';
  const cuesOf = (names: string[]) => {
    const sections = names.map((name, k) => ({ name, bars: 4, lines: k < 2 ? [{ i: k, t: 0 }] : [] }));
    const plan = { v: 1, file: '', bpm: 120, segments: [], bar1: 0, from: 'song', key: '', track: 1, click: 0.8, ok: { grid: true, sections: true, lyrics: true }, sections } as unknown as TrackPlan;
    return planTimeline(plan, lyrics, liveLines(lyrics), [], [], meter)!.cues.map((c) => [c.at, c.line]);
  };
  it('lights the words of the same part: “Verse” is “Verse 1” again', () => {
    expect(cuesOf(['Verse 1', 'Chorus', 'Verse', 'Chorus'])).toEqual([[0, 0], [4, 1], [8, 0], [12, 1]]);
  });
  it('never the words of another verse: “Verse 2” is not “Verse 1”', () => {
    expect(cuesOf(['Verse 1', 'Chorus', 'Verse 2', 'Bridge'])).toEqual([[0, 0], [4, 1]]);
  });
});

describe('the click’s accents against Time', () => {
  const every = (n: number, loud = 1, soft = 0.5) => Array.from({ length: 24 }, (_, i) => (i % n ? soft : loud));
  it('says when they disagree: 3 or 6 to the bar against 4/4, 4 against 3/4 or 6/8', () => {
    expect(accentClash(every(3), '4/4')).toBe(3);
    expect(accentClash(every(6), '4/4')).toBe(6);
    expect(accentClash(every(4), '3/4')).toBe(4);
    expect(accentClash(every(4), '6/8')).toBe(4);
  });
  it('says nothing when they can agree, or the accents aren’t clear', () => {
    expect(accentClash(every(4), '4/4')).toBeNull();
    expect(accentClash(every(2), '4/4')).toBeNull();
    expect(accentClash(every(3), '3/4')).toBeNull();
    expect(accentClash(every(3), '6/8')).toBeNull();
    expect(accentClash(every(3, 1, 0.9), '4/4')).toBeNull();
    expect(accentClash([1, 0.5, 0.5, 1, 0.5, 1, 0.5, 0.5, 0.5, 0.5, 1, 0.5, 1, 1], '4/4')).toBeNull();
    expect(accentClash(every(1), '4/4')).toBeNull();
  });
});

describe('a reference recording', () => {
  it('is never moved in key', () => {
    const plan = { v: 1, file: 'a', bpm: 120, segments: [], bar1: 0, from: 'audio', key: 'C', track: 1, click: 0.8, ok: { grid: true, sections: true, lyrics: true }, sections: [{ name: 'Verse', bars: 8, lines: [] }] };
    expect(playsInLive({ audio: 'a', trackPlan: plan, key: 'D', backingTrack: false }, false)).toBeNull();
    expect(playsInLive({ audio: 'a', trackPlan: plan, key: 'D', backingTrack: true }, false)?.shift).toBe(2);
  });
});
