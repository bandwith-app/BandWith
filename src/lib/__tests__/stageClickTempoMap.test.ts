import { describe, expect, it } from 'vitest';
import { beatAt, clickBeatAt, type ClickState } from '../stageClick';
import { buildTimeline, startPlayhead, type PlayheadState } from '../playhead';
import type { SongChart } from '../ireal';

// 4/4, 8 bars. The track's map: 120 for the first 4 bars (8 s), then 60 (a beat 1 s, a bar 4 s).
const chart: SongChart = {
  v: 1,
  source: 'ireal',
  title: 'Hudson Line',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Outro', bars: [{ chords: ['F'] }, { chords: ['G'] }, { chords: ['F'] }, { chords: ['C'] }] },
  ],
};
const mapped = buildTimeline({ chart, bpm: 120, tempoMap: { segments: [{ at: 0, bpm: 120 }, { at: 8_000, bpm: 60 }], firstDownbeatMs: 0 } })!;
const plain = buildTimeline({ chart, bpm: 120 })!;

const click: ClickState = { seq: 1, from: 'leader', on: true, bpm: 120, beats: 4, bars: null, startAt: 0, songId: 'r1' };
const head = (over: Partial<PlayheadState> = {}): PlayheadState => ({ ...startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: 0 }), ...over });
const follow = (over: Partial<PlayheadState> = {}, timeline = mapped) => ({ timeline, playhead: head(over), offset: 0 });

describe('The shared click follows the tempo map (plan part T)', () => {
  it('a 2-segment map: the click slows down with the track, on the playhead’s beats', () => {
    // At 120 both agree: 2.5 s in is beat 2 of bar 2.
    expect(clickBeatAt(click, 2_500, 0, follow())).toMatchObject({ count: 2, downbeat: false });
    // Bar 5 starts at 8 s, at 60: 9 s in is its beat 2, 9.5 s halfway through it.
    expect(clickBeatAt(click, 8_000, 0, follow())).toMatchObject({ count: 1, downbeat: true });
    expect(clickBeatAt(click, 9_000, 0, follow())).toMatchObject({ count: 2, onBeat: true });
    expect(clickBeatAt(click, 9_500, 0, follow()).phase).toBeCloseTo(0.5, 5);
    expect(clickBeatAt(click, 12_000, 0, follow())).toMatchObject({ count: 1, downbeat: true });
    // The click on its own BPM would have drifted: 12 s at 120 is beat 1 of bar 7, not of bar 6.
    expect(beatAt(click, 9_500, 0)).toMatchObject({ count: 4, phase: 0 });
  });

  it('the rehearsal speed and the leader’s clock offset apply to the mapped click too', () => {
    // At 80% (96 BPM) bar 5 starts at 10 s; the leader's clock is 300 ms ahead.
    const f = { timeline: mapped, playhead: head({ bpm: 96 }), offset: 300 };
    expect(clickBeatAt(click, 10_000 - 300, 300, f)).toMatchObject({ count: 1, downbeat: true });
    expect(clickBeatAt(click, 10_000 + 1_250 - 300, 300, f)).toMatchObject({ count: 2, onBeat: true });
  });

  it('before the song starts (the count-in), a count-in click, no map, another song or no playhead: the click on its own', () => {
    const before = { timeline: mapped, playhead: head({ startAt: 5_000 }), offset: 0 };
    expect(clickBeatAt(click, 1_500, 0, before)).toEqual(beatAt(click, 1_500, 0));
    const countIn = { ...click, bars: 2 };
    expect(clickBeatAt(countIn, 9_000, 0, follow())).toEqual(beatAt(countIn, 9_000, 0));
    expect(clickBeatAt(click, 9_500, 0, follow({}, plain))).toEqual(beatAt(click, 9_500, 0));
    expect(clickBeatAt(click, 9_500, 0, follow({ songId: 'r2' }))).toEqual(beatAt(click, 9_500, 0));
    expect(clickBeatAt(click, 9_500, 0, follow({ on: false }))).toEqual(beatAt(click, 9_500, 0));
    expect(clickBeatAt(click, 9_500, 0, null)).toEqual(beatAt(click, 9_500, 0));
  });

  it('a held section loops on the map’s beats; past the end of the song the click rests', () => {
    // Hold on bar 5 (8–12 s at 60): 13 s in is 1 s into it again, its beat 2.
    expect(clickBeatAt(click, 13_000, 0, follow({ hold: [4, 4] }))).toMatchObject({ count: 2, onBeat: true });
    // The song ends at 8 + 16 = 24 s.
    expect(clickBeatAt(click, 25_000, 0, follow())).toMatchObject({ beat: -1, done: false });
  });

  it('a grouped meter counts the bar’s groups (6/8 on the map: two counted beats a bar)', () => {
    const six = buildTimeline({ chart: { ...chart, time: '6/8' }, timeSignature: '6/8', bpm: 120, tempoMap: { segments: [{ at: 0, bpm: 120 }, { at: 4_000, bpm: 60 }], firstDownbeatMs: 0 } })!;
    const c68: ClickState = { ...click, bpm: 360, beats: 6, groups: [3, 3] };
    const f = { timeline: six, playhead: head(), offset: 0 };
    // At a dotted 120 a 6/8 bar is 1 s: bar 5 starts at 4 s, then at 60 a bar is 2 s, a tick 1/3 s.
    expect(clickBeatAt(c68, 4_000, 0, f)).toMatchObject({ count: 1, downbeat: true });
    expect(clickBeatAt(c68, 5_000, 0, f)).toMatchObject({ count: 2, onBeat: true });
    expect(clickBeatAt(c68, 4_000 + 1_000 / 3, 0, f)).toMatchObject({ count: 1, onBeat: false });
  });
});

describe('A meter change at one BPM (Practice, Codex 12-18 #7)', () => {
  // 120 BPM: bar 1 in 4/4 (2 s), then 3/4 (1.5 s a bar). Bar 3 starts at 3.5 s.
  const waltz: SongChart = {
    v: 1,
    source: 'ireal',
    title: 'Two Meters',
    time: '4/4',
    sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F'], time: '3/4' }, { chords: ['G'] }, { chords: ['C'] }] }],
  };
  const tl = buildTimeline({ chart: waltz, bpm: 120 })!;

  it('the beat light keeps the bars of the song: the downbeat of bar 3 is beat 1, not beat 4', () => {
    const f = { timeline: tl, playhead: head(), offset: 0 };
    expect(clickBeatAt(click, 2_000, 0, f)).toMatchObject({ count: 1, downbeat: true });
    expect(clickBeatAt(click, 3_500, 0, f)).toMatchObject({ count: 1, downbeat: true });
    expect(clickBeatAt(click, 4_000, 0, f)).toMatchObject({ count: 2, downbeat: false });
  });
});

describe('The click and the timeline’s meters (Codex 12-18 round 2, #6)', () => {
  it('4/4 → 6/8 at one BPM: the 6/8 bar is counted in its two dotted beats, its eighths are not beats', () => {
    const chart: SongChart = { v: 1, source: 'ireal', title: 'x', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F'], time: '6/8' }, { chords: ['G'] }] }] };
    // The song's own 4/4 (a time signature of its own: counted in beats, not ticks).
    const tl = buildTimeline({ chart, bpm: 120, timeSignature: '4/4' })!;
    const f = { timeline: tl, playhead: head(), offset: 0 };
    // Bar 2 (6/8) starts at 2 s: a dotted beat every half second, an eighth every 1/6 s.
    expect(clickBeatAt(click, 2_000, 0, f)).toMatchObject({ count: 1, downbeat: true, onBeat: true });
    expect(clickBeatAt(click, 2_170, 0, f)).toMatchObject({ count: 1, onBeat: false });
    expect(clickBeatAt(click, 2_500, 0, f)).toMatchObject({ count: 2, onBeat: true });
    expect(clickBeatAt(click, 3_000, 0, f)).toMatchObject({ count: 1, downbeat: true });
  });

  it('a click counted in 4 on a song that plays only 3/4 bars (an arrangement leaving out the 4/4 intro): the song’s bars', () => {
    const chart: SongChart = { v: 1, source: 'ireal', title: 'x', time: '3/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }] }] };
    const tl = buildTimeline({ chart, bpm: 120 })!;
    const f = { timeline: tl, playhead: head(), offset: 0 };
    expect(clickBeatAt(click, 1_500, 0, f)).toMatchObject({ count: 1, downbeat: true });
  });
});

describe('The click set at another speed than the song’s bars (Codex 12-18 round 3, #4)', () => {
  it('a click from an intro at "= 90" on an arrangement without it (only 120 bars): the song’s bars, not 90', () => {
    // The verse at the song's 120 in 4/4: a bar every 2 s. The click was set at the left-out intro's 90.
    const chart: SongChart = { v: 1, source: 'ireal', title: 'x', time: '4/4', sections: [{ label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }] }] };
    const tl = buildTimeline({ chart, bpm: 120 })!;
    const f = { timeline: tl, playhead: head(), offset: 0 };
    const slow = { ...click, bpm: 90 };
    expect(clickBeatAt(slow, 2_000, 0, f)).toMatchObject({ count: 1, downbeat: true });
    expect(clickBeatAt(slow, 2_500, 0, f)).toMatchObject({ count: 2, downbeat: false });
    // At the song's own speed, its own beats as ever.
    expect(clickBeatAt(click, 2_500, 0, f)).toMatchObject({ count: 2, downbeat: false });
  });
});

describe('A song slower than the click goes (Codex 12-18 round 4, #6)', () => {
  it('24 BPM: the click is held at 30, so the light counts the song’s bars, downbeat on bar 2', () => {
    const chart: SongChart = { v: 1, source: 'ireal', title: 'x', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }] }] };
    const tl = buildTimeline({ chart, bpm: 24 })!;
    const f = { timeline: tl, playhead: head({ bpm: 24 }), offset: 0 };
    const held = { ...click, bpm: 30 };
    // A beat is 2.5 s: bar 2 starts at 10 s.
    expect(clickBeatAt(held, 10_000, 0, f)).toMatchObject({ count: 1, downbeat: true });
  });
});
