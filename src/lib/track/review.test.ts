// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { songMeter } from '@/lib/meter';
import { lyricsHash } from '@/lib/lineTiming';
import type { Song } from '@/lib/services/songs';
import { playsInLive } from './live';
import { lineTicks, linesStay, planAgainst, planColumns, planStale, type TrackPlan } from './plan';
import { planPlayed } from './timeline';

const meter = songMeter({ timeSignature: '4/4', chart: null });
const WORDS = 'north wall\ngreen door';
const FILE = 'sb://songs/a/track.wav';
const plan = (more: Partial<TrackPlan> = {}): TrackPlan => ({
  v: 1,
  file: FILE,
  bpm: 120,
  segments: [{ at: 1234, bpm: 120 }],
  bar1: 1234,
  from: 'audio',
  ok: { grid: true, sections: true, lyrics: true },
  sections: [{ name: 'Verse', bars: 4, lines: [{ i: 0, t: 0 }] }, { name: 'Chorus', bars: 4, lines: [{ i: 1, t: 0 }] }],
  key: '',
  track: 1,
  click: 0.8,
  ...more,
});
const song = (more: Record<string, unknown> = {}) => ({ id: 's', lyrics: WORDS, audio_url: FILE, time_signature: '4/4', chord_chart: null, ...more }) as unknown as Song;
const saved = (base: Song, p: TrackPlan) => ({ ...base, ...planColumns(base, {}, p) }) as unknown as Song & { track_plan: TrackPlan; first_downbeat_ms: number; line_timing: { at: number[] } | null; tempo_map: unknown };

describe('B1: the page never writes over newer times', () => {
  const first = saved(song(), plan());
  // The app of before syncs again: bar 1 and the lines are its own now.
  const newer = { ...first, first_downbeat_ms: 1500, line_timing: { v: 1, hash: lyricsHash(WORDS), at: [0, 8], mode: 'tap' } } as typeof first;

  it('knows the columns it came from', () => {
    expect(planStale(first.track_plan, first)).toBe(false);
    expect(planStale(first.track_plan, newer)).toBe(true);
    expect(planStale(first.track_plan, { ...first, tempo_map: undefined })).toBe(false);
    expect(planStale(first.track_plan, { ...first, tempo_map: { segments: [{ at: 1, bpm: 90 }] } })).toBe(true);
  });
  it('writes none of the three over them, and drives nothing', () => {
    expect(Object.keys(planColumns(newer, { bpm: 121 }, planAgainst(newer.track_plan, newer)!))).toEqual(['track_plan']);
    expect(planPlayed(first.track_plan, FILE, first)).not.toBeNull();
    expect(planPlayed(first.track_plan, FILE, newer)).toBeNull();
    expect(planPlayed(first.track_plan, FILE, { lineTiming: newer.line_timing, firstDownbeatMs: 1500 })).toBeNull();
  });
});

describe('B2 and A2: only what somebody confirmed is written', () => {
  const had = { v: 1, hash: lyricsHash(WORDS), at: [0, 8], mode: 'tap' };
  const base = song({ first_downbeat_ms: 2000, line_timing: had, track_arrangement: { v: 1, audio: 'x', order: [] } });

  it('no tempo, bar 1 or lines before the tempo is confirmed', () => {
    const p = plan({ ok: { grid: false, sections: true, lyrics: true } });
    expect(Object.keys(planColumns(base, {}, p))).toEqual(['track_plan']);
    expect(planPlayed(p, FILE)).toBeNull();
  });
  it('lines nobody confirmed stay as they were, never emptied', () => {
    const out = planColumns(base, {}, plan({ ok: { grid: true, sections: false, lyrics: false } }));
    expect(out).not.toHaveProperty('line_timing');
    expect(out).not.toHaveProperty('track_arrangement');
    expect(out.first_downbeat_ms).toBe(1234);
  });
  it('a confirmed cut takes its place', () => {
    const out = planColumns(base, {}, plan({ skip: [1], sections: [{ name: 'Verse', bars: 4, lines: [{ i: 0, t: 0 }] }] }));
    expect(out.line_timing).toBeNull();
    expect(out.track_arrangement).toBeNull();
  });
});

describe('A1: a section’s bars changed', () => {
  it('lines already in place stay at their instant', () => {
    const before = plan().sections;
    const after = linesStay(before, [{ ...before[0], bars: 6 }, before[1]], meter)!;
    expect(lineTicks({ sections: after }, meter).map((l) => l.tick)).toEqual([0, 16]);
  });
  it('a line that no longer has its instant: null, to be checked again', () => {
    const before = plan().sections;
    expect(linesStay(before, [{ ...before[0], bars: 2 }, { ...before[1], bars: 1 }], meter)).toBeNull();
  });
});

describe('A3: track left, click right only on a song on bars with its tempo confirmed', () => {
  const s = { audio: FILE, key: '', backingTrack: true };
  it('any other song plays as it is', () => {
    expect(playsInLive(s, true)).toBeNull();
    expect(playsInLive({ ...s, trackPlan: plan({ ok: { grid: false, sections: true, lyrics: true } }) }, true)).toBeNull();
    expect(playsInLive({ ...s, trackPlan: plan() }, true)?.split).toBe(true);
  });
  it('a plan whose song was timed again elsewhere gives no click', () => {
    const first = saved(song(), plan());
    expect(playsInLive({ ...s, trackPlan: first.track_plan, firstDownbeatMs: 9999 }, true)).toBeNull();
  });
});
