import { describe, expect, it } from 'vitest';
import { meterOf } from './meter';
import { countInPlan, COUNTIN_LEAD_MS } from './countIn';
import { buildTimeline, startPlayhead } from './playhead';
import { audioCue, audioStart, planPlay } from './playSequence';
import type { SongChart } from './ireal';

const m44 = meterOf('4/4');
const song = { id: 'r1', bpm: 120, meter: m44 };

describe('one Play (plan L4): count-in, then bar 1, then the audio', () => {
  it('always a count-in in the song\'s BPM and meter, then the playhead at bar 1 where it ends', () => {
    const p = planPlay({ from: 'leader', song, now: 10_000 });
    expect(p.countIn).toMatchObject({ on: true, songId: 'r1', bpm: 120, time: '4/4', bars: 1, pickup: 0, startAt: 10_000 + COUNTIN_LEAD_MS });
    const end = p.countIn.startAt + countInPlan(p.countIn).endAt;
    expect(p.playhead).toMatchObject({ on: true, songId: 'r1', bpm: 120, bar: 0, startAt: end });
    expect(p.bar1At).toBe(end);
    // 4 beats at 500 ms.
    expect(end).toBe(10_000 + COUNTIN_LEAD_MS + 2_000);
  });

  it('two bars, a pickup: as the song says', () => {
    const p = planPlay({ from: 'leader', song: { ...song, countInBars: 2, pickupBeats: 1 }, now: 0 });
    expect(p.countIn).toMatchObject({ bars: 2, pickup: 1 });
    expect(p.playhead.startAt).toBe(p.countIn.startAt + countInPlan(p.countIn).endAt);
  });

  it('a song with a track: counted in too (reverses the 21 Nov choice); the track plays bar 1 on the beat', () => {
    const p = planPlay({ from: 'leader', song: { ...song, audio: true, firstDownbeatMs: 800 }, now: 0 });
    expect(p.countIn.on).toBe(true);
    // Position 0 of the file plays 800 ms before bar 1.
    expect(p.audio).toEqual({ zeroAt: p.bar1At - 800 });
  });

  it('the count is already in the track: the app adds none, and the file plays from its start', () => {
    const p = planPlay({ from: 'leader', song: { ...song, audio: true, backingTrack: true, countInBars: 0, firstDownbeatMs: 2_000 }, now: 10_000, prev: { countIn: { seq: 7 } } });
    expect(p.countIn.on).toBe(false);
    expect(p.countIn.seq).toBeGreaterThan(7);
    expect(p.audio).toEqual({ zeroAt: 10_000 + COUNTIN_LEAD_MS });
    expect(p.bar1At).toBe(10_000 + COUNTIN_LEAD_MS + 2_000);
    expect(p.playhead).toMatchObject({ on: true, bar: 0, startAt: p.bar1At });
  });

  it('the same song played by the band alone, or with no file to count: one bar', () => {
    for (const over of [{ audio: true }, { backingTrack: true }]) expect(planPlay({ from: 'l', song: { ...song, countInBars: 0, ...over }, now: 0 }).countIn).toMatchObject({ on: true, bars: 1 });
  });

  it('no "first downbeat at" yet: the file starts on bar 1', () => {
    expect(planPlay({ from: 'l', song: { ...song, audio: true }, now: 0 }).audio?.zeroAt).toBe(planPlay({ from: 'l', song, now: 0 }).bar1At);
  });

  it('a track that starts at another tempo (part T): the count-in runs at bar 1\'s, the playhead keeps the song\'s BPM', () => {
    const p = planPlay({ from: 'leader', song: { ...song, countInBpm: 100 }, now: 10_000 });
    expect(p.countIn.bpm).toBe(100);
    // 4 beats at 600 ms.
    expect(p.bar1At).toBe(10_000 + COUNTIN_LEAD_MS + 2_400);
    expect(p.playhead.bpm).toBe(120);
  });

  it('somebody in the band counts: Play is the one, bar 1 is now, and the file is at its first downbeat', () => {
    const p = planPlay({ from: 'leader', song: { ...song, audio: true, firstDownbeatMs: 800, pickupBeats: 1, fileFromTop: true }, byBand: true, now: 10_000 });
    expect(p.countIn.on).toBe(false);
    expect(p.playhead).toMatchObject({ on: true, bar: 0, startAt: 10_000 });
    expect(p.bar1At).toBe(10_000);
    expect(p.audio).toEqual({ zeroAt: 9_200 });
    // The count is in the backing track: it plays from its start, as ever.
    const track = { ...song, audio: true, backingTrack: true, countInBars: 0, firstDownbeatMs: 2_000 };
    expect(planPlay({ from: 'l', song: track, byBand: true, now: 0 })).toMatchObject({ bar1At: COUNTIN_LEAD_MS + 2_000, audio: { zeroAt: COUNTIN_LEAD_MS } });
  });

  it('somebody in the band counts, and the app plays a file with a part before bar 1: Play starts the file at its top, nothing is cut', () => {
    const p = planPlay({ from: 'l', song: { ...song, audio: true, firstDownbeatMs: 16_000, fileFromTop: true }, byBand: true, now: 10_000 });
    expect(p.countIn.on).toBe(false);
    expect(p.audio).toEqual({ zeroAt: 10_000 });
    expect(p.playhead.startAt).toBe(26_000);
    // The file is played outside the app: the band's one is all there is to go by.
    expect(planPlay({ from: 'l', song: { ...song, audio: true, firstDownbeatMs: 16_000 }, byBand: true, now: 10_000 }).bar1At).toBe(10_000);
  });

  it('no audio: nothing to play', () => {
    expect(planPlay({ from: 'l', song, now: 0 }).audio).toBeNull();
  });

  it('the new states are newer than the ones before', () => {
    const p = planPlay({ from: 'l', song, now: 0, prev: { countIn: { seq: 50 }, playhead: { seq: 70 } } });
    expect(p.countIn.seq).toBeGreaterThan(50);
    expect(p.playhead.seq).toBeGreaterThan(70);
  });

  it('a song with no BPM can\'t be counted in: none', () => {
    expect(() => planPlay({ from: 'l', song: { ...song, bpm: 0 }, now: 0 })).toThrow();
  });
});

// 4/4 at 120: 2 s a bar.
const chart: SongChart = { v: 1, source: 'ireal', title: 'x', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] }] };
const tl = buildTimeline({ chart, bpm: 120 })!;

describe('the audio follows the playhead (any phone can be the Regia)', () => {
  it('from bar 1: position 0 of the file is the first downbeat before bar 1, in my clock', () => {
    const head = startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: 50_000 });
    // The leader's clock is 300 ms ahead of mine.
    expect(audioCue(head, tl, { firstDownbeatMs: 800, offset: 300 })).toEqual({ songId: 'r1', zeroAt: 50_000 - 300 - 800 });
  });

  it('Sync here to bar 3: the file is where bar 3 is in it', () => {
    const head = { ...startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: 60_000 }), bar: 2 };
    expect(audioCue(head, tl, { firstDownbeatMs: 800, offset: 0 })?.zeroAt).toBe(60_000 - 4_000 - 800);
  });

  it('stopped or held: no cue (a held section can\'t loop a recording)', () => {
    const head = startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: 0 });
    expect(audioCue({ ...head, on: false }, tl, { firstDownbeatMs: 0, offset: 0 })).toBeNull();
    expect(audioCue({ ...head, hold: [0, 3] }, tl, { firstDownbeatMs: 0, offset: 0 })).toBeNull();
  });
});

describe('starting the file at the right moment', () => {
  it('ahead of time: wait, then play from 0', () => {
    expect(audioStart(10_000, 9_000)).toEqual({ waitMs: 1_000, seekMs: 0 });
  });

  it('late (a phone that joined, a slow load): play now, from where the song is', () => {
    expect(audioStart(10_000, 12_345)).toEqual({ waitMs: 0, seekMs: 2_345 });
  });
});

describe('a file that goes on from the middle (Resume)', () => {
  it('waits for the bar: nothing plays during the count-in', () => {
    // Bar 12 starts at 50 000; the file's own 0 was at 27 200.
    expect(audioStart(27_200, 47_000, 50_000)).toEqual({ waitMs: 3_000, seekMs: 22_800 });
    // Late: from where the song is.
    expect(audioStart(27_200, 51_000, 50_000)).toEqual({ waitMs: 0, seekMs: 23_800 });
  });
});
