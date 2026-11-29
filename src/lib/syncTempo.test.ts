import { describe, expect, it } from 'vitest';
import { buildTimeline, playheadAt, startPlayhead, type PlayheadState } from './playhead';
import { nudgeTempo, syncHere, tapTempoBpm, TAPS_NEEDED } from './syncTempo';
import type { SongChart } from './ireal';

// 4/4 at 120: a beat is 500 ms, a bar 2 s. 8 bars.
const chart: SongChart = {
  v: 1,
  source: 'ireal',
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }, { chords: ['F'] }, { chords: ['C'] }] },
  ],
};
const tl = buildTimeline({ chart, bpm: 120 })!;
const head = (over: Partial<PlayheadState> = {}): PlayheadState => ({ ...startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: 0 }), ...over });

describe('Sync here (plan L2): the leader moves the band to a bar, on the beat', () => {
  it('the bar starts on the running beat nearest to the press, not at the press itself', () => {
    // Pressed at 5_120 ms: 120 ms after a beat. The chorus (bar 4) starts on that beat (5_000).
    const next = syncHere(head(), tl, 4, 5_120);
    expect(next.bar).toBe(4);
    expect(next.startAt).toBe(5_000);
    expect(next.seq).toBeGreaterThan(head().seq);
    const pos = playheadAt(tl, next, 5_120);
    expect(pos.bar).toBe(4);
    expect(pos.beat).toBe(0);
  });

  it('pressed just before a beat: that beat', () => {
    expect(syncHere(head(), tl, 4, 5_430).startAt).toBe(5_500);
  });

  it('the beat grid never jumps: the click and the chords keep their time', () => {
    const next = syncHere(head(), tl, 6, 7_260);
    // Every beat still falls on a multiple of 500 ms.
    expect(next.startAt % 500).toBe(0);
  });

  it('a lyric line starting mid-bar: its beat lands on the press', () => {
    // Line at bar 2 + half (beat 3). Pressed at 9_040 → beat at 9_000 is beat 3 of bar 2.
    const next = syncHere(head(), tl, 2.5, 9_040);
    expect(playheadAt(tl, next, 9_000)).toMatchObject({ bar: 2, beat: 2 });
  });

  it('a hold that does not hold the bar ends; one that does stays', () => {
    expect(syncHere(head({ hold: [0, 3] }), tl, 5, 1_000).hold).toBeNull();
    expect(syncHere(head({ hold: [4, 7] }), tl, 5, 1_000).hold).toEqual([4, 7]);
  });

  it('not running: it starts there now', () => {
    const next = syncHere(head({ on: false }), tl, 3, 12_345);
    expect(next).toMatchObject({ on: true, bar: 3, startAt: 12_345 });
  });

  it('a target out of the song is clamped', () => {
    expect(syncHere(head(), tl, 99, 1_000).bar).toBe(7);
    expect(syncHere(head(), tl, -3, 1_000).bar).toBe(0);
  });
});

describe('tap tempo', () => {
  const taps = (ms: number, n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i * ms);

  it(`needs ${TAPS_NEEDED} taps`, () => {
    expect(TAPS_NEEDED).toBe(4);
    expect(tapTempoBpm(taps(500, 3))).toBeNull();
    expect(tapTempoBpm(taps(500, 4))).toBe(120);
  });

  it('reads the BPM from the steady taps (to one decimal)', () => {
    expect(tapTempoBpm(taps(600, 4))).toBe(100);
    expect(tapTempoBpm([0, 480, 1000, 1490, 1990])).toBeCloseTo(120.6, 1);
  });

  it('uneven taps are no tempo (a mistap, not a change)', () => {
    expect(tapTempoBpm([0, 500, 1300, 1500])).toBeNull();
  });

  it('only the last taps count; a pause starts again', () => {
    expect(tapTempoBpm([...taps(400, 4), ...taps(500, 4, 5_000)])).toBe(120);
    expect(tapTempoBpm([0, 500, 1000, 3_500])).toBeNull();
  });

  it('out of range: none', () => {
    expect(tapTempoBpm(taps(100, 4))).toBeNull();
    expect(tapTempoBpm(taps(2_500, 4))).toBeNull();
  });
});

describe('nudge the tempo from the taps', () => {
  it('same place in the song, new BPM, the beat on the last tap', () => {
    // Running at 120 from 0; the band plays a little faster: taps at 125 BPM (480 ms), last at 6_010.
    const s = nudgeTempo(head(), tl, 125, 6_010);
    expect(s.bpm).toBe(125);
    expect(s.seq).toBeGreaterThan(head().seq);
    // At the last tap the playhead is on a beat (phase × 4 is whole), the same bar as before.
    const pos = playheadAt(tl, s, 6_010);
    expect(pos.bar).toBe(3);
    expect(Math.abs(pos.phase * 4 - Math.round(pos.phase * 4))).toBeLessThan(1e-6);
    // From there, beats every 480 ms.
    expect(playheadAt(tl, s, 6_010 + 480).beat).toBe((pos.beat + 1) % 4);
  });

  it('keeps the rehearsal speed field, only the BPM played changes', () => {
    expect(nudgeTempo(head({ speed: 0.8, bpm: 96 }), tl, 100, 3_000)).toMatchObject({ speed: 0.8, bpm: 100 });
  });

  it('a hold stays', () => {
    expect(nudgeTempo(head({ hold: [0, 3] }), tl, 118, 1_000).hold).toEqual([0, 3]);
  });
});
