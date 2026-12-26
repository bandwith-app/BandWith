import { afterEach, describe, expect, it, vi } from 'vitest';
import { meterOf } from './meter';
import { listenPlan, playSong, songBeats, startPlan } from './songSound';

const four = meterOf('4/4');
const at = (b: { at: number }[]) => b.map((x) => Math.round(x.at));

describe('the beats of a recording', () => {
  it('from bar 1 on, through a change, the bars marked', () => {
    const b = songBeats({ segments: [{ at: 0, bpm: 120 }, { at: 4000, bpm: 60 }], bpm: 120, meter: four, bar1: 0 }, 7000);
    expect(at(b)).toEqual([0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7000]);
    expect(at(b.filter((x) => x.bar))).toEqual([0, 2000, 4000]);
  });
  it('and back from bar 1, for what comes before it', () => {
    const b = songBeats({ segments: [], bpm: 120, meter: four, bar1: 2200 }, 3000);
    expect(at(b)).toEqual([200, 700, 1200, 1700, 2200, 2700]);
    expect(at(b.filter((x) => x.bar))).toEqual([200, 2200]);
  });
  it('a 7/8 is three and a half quarters, not four', () => {
    const b = songBeats({ segments: [], bpm: 120, meter: meterOf('7/8'), bar1: 0 }, 3600);
    expect(at(b)).toEqual([0, 500, 1000, 1750, 2250, 2750, 3500]);
    expect(at(b.filter((x) => x.bar))).toEqual([0, 1750, 3500]);
  });
  it('a 6/8 counts two', () => {
    expect(at(songBeats({ segments: [], bpm: 60, meter: meterOf('6/8'), bar1: 0 }, 4000).filter((x) => x.bar))).toEqual([0, 2000, 4000]);
  });
  it('no tempo, no beats', () => {
    expect(songBeats({ segments: [], bpm: null, meter: four, bar1: 0 }, 1000)).toEqual([]);
  });
});

describe('Listen and Hear it', () => {
  it('Listen goes on to the end of a ten minute song', () => {
    const p = listenPlan({ segments: [], bpm: 180, meter: four, bar1: 1000 }, 60_000, 600_000);
    expect(p.fileAt).toBe(-60_000);
    expect(p.clicks[p.clicks.length - 1].at).toBeGreaterThan(539_000);
  });
  const song = { bpm: 120, meter: four, countInBars: 1, pickupBeats: 0 };
  const beats = { segments: [], bpm: 120, meter: four, bar1: null };
  it('the band alone: one bar, then four', () => {
    const p = startPlan(song, beats);
    expect(p.fileAt).toBeNull();
    expect(p.bar1At).toBe(2000);
    expect(p.clicks).toHaveLength(4 + 16);
    expect(p.until).toBe(10_000);
  });
  it('a track with bar 1 at two bars: heard from its start, the count on its last bar', () => {
    const p = startPlan({ ...song, audio: true, backingTrack: true, firstDownbeatMs: 4000 }, { ...beats, bar1: 4000 });
    expect(p.fileAt).toBe(0);
    expect(p.bar1At).toBe(4000);
    expect(p.clicks[0].at).toBe(2000);
  });
  it('the count in the track: nothing of ours before bar 1', () => {
    const p = startPlan({ ...song, countInBars: 0, audio: true, backingTrack: true, firstDownbeatMs: 2000 }, { ...beats, bar1: 2000 });
    expect(p.fileAt).toBe(0);
    expect(p.clicks[0].at).toBe(p.bar1At);
    expect(p.bar1At).toBe(2000);
  });
  it('two beats before the 1: 4, 3, then the song comes in', () => {
    const p = startPlan({ ...song, pickupBeats: 2 }, beats);
    expect(at(p.clicks).slice(0, 4)).toEqual([0, 500, 1000, 2000]);
  });
});

describe('playing it', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('is unlocked by the tap, lays the click as it goes, and stops whole', async () => {
    vi.useFakeTimers();
    const osc: number[] = [];
    const node = () => ({ connect: (x: unknown) => x, disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
    const resume = vi.fn(async () => {});
    const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
    const source = { ...node(), buffer: null };
    const ctx = {
      state: 'suspended', currentTime: 0, destination: {}, resume,
      createOscillator: () => ({ ...node(), frequency: param, start: (t: number) => osc.push(t) }),
      createGain: () => ({ ...node(), gain: param }),
      createBufferSource: () => source,
    };
    vi.stubGlobal('AudioContext', function () { return ctx; });
    const { __resetLiveAudio } = await import('./liveAudio');
    __resetLiveAudio();
    const end = vi.fn();
    const p = playSong({ clicks: [0, 500, 1000, 1500, 2000].map((x) => ({ at: x, bar: x === 0 })), fileAt: -3000, bar1At: 0, until: 2400 }, {} as AudioBuffer, end)!;
    expect(resume).toHaveBeenCalled();
    expect(source.start).toHaveBeenCalledWith(0.12, 3);
    expect(osc).toHaveLength(1);
    ctx.currentTime = 0.3;
    vi.advanceTimersByTime(150);
    expect(osc).toHaveLength(2);
    ctx.currentTime = 0.9;
    vi.advanceTimersByTime(150);
    expect(osc).toHaveLength(3);
    ctx.currentTime = 2.6;
    vi.advanceTimersByTime(150);
    expect(end).toHaveBeenCalledOnce();
    expect(source.stop).toHaveBeenCalledOnce();
    p.stop();
    expect(source.stop).toHaveBeenCalledOnce();
    __resetLiveAudio();
  });

  it('a call takes the sound: it is over, and doesn’t start again by itself after', async () => {
    vi.useFakeTimers();
    const node = () => ({ connect: (x: unknown) => x, disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
    const source = { ...node(), buffer: null };
    const told = new Set<() => void>();
    const ctx = {
      state: 'running', currentTime: 0, destination: {}, resume: async () => {}, createBufferSource: () => source,
      addEventListener: (_: string, l: () => void) => told.add(l), removeEventListener: (_: string, l: () => void) => told.delete(l),
    };
    vi.stubGlobal('AudioContext', function () { return ctx; });
    const { __resetLiveAudio } = await import('./liveAudio');
    __resetLiveAudio();
    const end = vi.fn();
    playSong({ clicks: [], fileAt: 0, bar1At: 0, until: 60_000 }, {} as AudioBuffer, end);
    ctx.state = 'interrupted';
    told.forEach((l) => l());
    expect(end).toHaveBeenCalledOnce();
    expect(source.stop).toHaveBeenCalledOnce();
    __resetLiveAudio();
  });
});
