// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { songMeter } from '@/lib/meter';
import { findGrid, heardOf } from './grid';
import { playsInLive } from './live';
import { mixOf } from './mix';
import type { TrackSound } from './sound';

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

describe('a reference recording', () => {
  it('is never moved in key', () => {
    const plan = { v: 1, file: 'a', bpm: 120, segments: [], bar1: 0, from: 'audio', key: 'C', track: 1, click: 0.8, ok: { grid: true, sections: true, lyrics: true }, sections: [{ name: 'Verse', bars: 8, lines: [] }] };
    expect(playsInLive({ audio: 'a', trackPlan: plan, key: 'D', backingTrack: false }, false)).toBeNull();
    expect(playsInLive({ audio: 'a', trackPlan: plan, key: 'D', backingTrack: true }, false)?.shift).toBe(2);
  });
});
