import { describe, expect, it } from 'vitest';
import type { SongChart } from './ireal';
import { countInPlan } from './countIn';
import { planResume } from './playSequence';
import {
  barStarts,
  buildTimeline,
  holdSection,
  inPlace,
  movePause,
  parsePlayheadState,
  pausedPosition,
  pausePlayhead,
  playheadAt,
  releaseHold,
  setPlayheadSpeed,
  startPlayhead,
  stopPlayhead,
  type PlayheadState,
  type Timeline,
} from './playhead';

const bars = (n: number, extra: object = {}) => Array.from({ length: n }, (_, i) => ({ chords: ['C'], ...(i === n - 1 ? extra : {}) }));
const song = (sections: SongChart['sections'], more: object = {}): Timeline =>
  buildTimeline({ chart: { v: 1, source: 'ireal', title: 'Hudson Line', time: '4/4', sections } as SongChart, bpm: 120, timeSignature: '4/4', ...more })!;
/** Verse 8 bars, Chorus 8 bars, 4/4 at 120: a bar is 2 s. */
const tl = song([
  { label: 'Verse', bars: bars(8) },
  { label: 'Chorus', bars: bars(8) },
] as SongChart['sections']);
const play = (startAt = 0, bpm = 120): PlayheadState => startPlayhead({ from: 'maya', songId: 'r1', bpm, startAt });
/** Bar 12 (index 11), its third beat. */
const inBar12 = 11 * 2_000 + 1_100;
const resume = (state: PlayheadState, timeline = tl, now = 90_000) => planResume({ from: 'sam', state, timeline, countInBars: 1, style: 'down', now });

describe('pause', () => {
  it('keeps the bar being played, stopped', () => {
    // The very state that was playing: one made after it can carry the same clock (seq is in tenths of a second).
    const playing = play();
    const s = pausePlayhead(playing, inBar12, tl);
    expect(s).toMatchObject({ on: false, paused: true, bar: 11, songId: 'r1' });
    expect(s.seq).toBeGreaterThan(playing.seq);
    expect(inPlace(s)).toBe(true);
    expect(inPlace(stopPlayhead(s))).toBe(false);
    expect(stopPlayhead(s)).not.toHaveProperty('paused');
  });

  it('is at the start of that bar, however long it lasts', () => {
    const s = pausePlayhead(play(), inBar12, tl);
    expect(pausedPosition(tl, s)).toMatchObject({ bar: 11, phase: 0, section: 1, before: false, waiting: false, done: false });
  });

  it('in the first count-in, and past the end: a plain stop', () => {
    expect(pausePlayhead(play(5_000), 3_000, tl).paused).toBeUndefined();
    expect(pausePlayhead(play(), 40_000, tl).paused).toBeUndefined();
  });

  it('in bar 1 it is a pause', () => {
    expect(pausePlayhead(play(), 500, tl)).toMatchObject({ paused: true, bar: 0 });
  });

  it('in the count-in of a resume: back to the same place', () => {
    const again = resume(pausePlayhead(play(), inBar12, tl))!.playhead;
    expect(pausePlayhead(again, 91_000, tl)).toMatchObject({ paused: true, bar: 11 });
  });

  it('during Hold: the bar of the round being played, still on Hold', () => {
    const held = holdSection(play(), 9 * 2_000, tl);
    // The Chorus (bars 9 to 16) a second time round: bar 10 again.
    const s = pausePlayhead(held, 17 * 2_000 + 100, tl);
    expect(s).toMatchObject({ on: false, paused: true, bar: 9, hold: [8, 15] });
    // Resumed, the section goes on repeating; stopped in the count-in, it still does.
    const again = resume(s)!.playhead;
    expect(again).toMatchObject({ on: true, bar: 9, hold: [8, 15] });
    expect(playheadAt(tl, again, again.startAt + 7 * 2_000 + 100).bar).toBe(8);
    expect(pausePlayhead(again, again.startAt - 500, tl)).toMatchObject({ paused: true, bar: 9, hold: [8, 15] });
    // Another bar of the section keeps it, one outside ends it, like a jump.
    expect(movePause(s, 12, tl).hold).toEqual([8, 15]);
    expect(movePause(s, 3, tl).hold).toBeNull();
    // Let go while paused: paused there, without it.
    expect(releaseHold(s, 99_000, tl)).toMatchObject({ on: false, paused: true, bar: 9, hold: null });
    expect(stopPlayhead(s).hold).toBeNull();
  });

  it('waiting on a fermata: that bar', () => {
    const f = song([
      { label: 'Verse', bars: bars(4, { fermata: true }) },
      { label: 'Chorus', bars: bars(4) },
    ] as SongChart['sections']);
    expect(playheadAt(f, play(), 60_000).waiting).toBe(true);
    expect(pausePlayhead(play(), 60_000, f)).toMatchObject({ paused: true, bar: 3 });
  });

  it('can be moved to another bar, never out of the song', () => {
    const s = pausePlayhead(play(), inBar12, tl);
    expect(movePause(s, 8.5, tl)).toMatchObject({ paused: true, on: false, bar: 8 });
    expect(movePause(s, 99, tl).bar).toBe(15);
    expect(movePause(s, 8, tl).seq).toBeGreaterThan(s.seq);
    const playing = play();
    expect(movePause(playing, 3, tl)).toBe(playing);
  });
});

describe('on the wire', () => {
  it('a pause is read back; an older app reads a stop at that bar', () => {
    const s = pausePlayhead(play(), inBar12, tl);
    expect(parsePlayheadState(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(s.on).toBe(false);
  });

  it('never paused while playing', () => {
    expect(parsePlayheadState({ ...play(), paused: true })).not.toHaveProperty('paused');
    expect(parsePlayheadState({ ...stopPlayhead(play()), paused: 'yes' })).not.toHaveProperty('paused');
  });
});

describe('resume', () => {
  it('counts in, then the paused bar from its start', () => {
    const plan = resume(pausePlayhead(play(), inBar12, tl))!;
    expect(plan.playhead).toMatchObject({ on: true, bar: 11, bpm: 120, from: 'sam', startAt: plan.startAt, hold: null });
    expect(plan.playhead).not.toHaveProperty('paused');
    expect(plan.countIn.startAt + countInPlan(plan.countIn).endAt).toBe(plan.startAt);
    expect(playheadAt(tl, plan.playhead, plan.startAt - 500)).toMatchObject({ bar: 11, before: true });
    expect(playheadAt(tl, plan.playhead, plan.startAt + 2_000)).toMatchObject({ bar: 12, before: false });
  });

  it('newer than the pause, and than the count before', () => {
    const s = pausePlayhead(play(), inBar12, tl);
    const plan = planResume({ from: 'maya', state: s, timeline: tl, style: 'up', now: 0, prev: { countIn: { seq: 9_000 } } })!;
    expect(plan.playhead.seq).toBeGreaterThan(s.seq);
    expect(plan.countIn.seq).toBeGreaterThan(9_000);
  });

  it('at the band’s tempo: the rehearsal speed stays', () => {
    const slow = setPlayheadSpeed(play(), 120, 0.8, 1_000, tl);
    const plan = resume(pausePlayhead(slow, 8_000, tl))!;
    expect(plan.countIn.bpm).toBe(96);
    expect(plan.playhead).toMatchObject({ bpm: 96, speed: 0.8 });
  });

  it('at the bar’s own tempo and meter', () => {
    const t2 = song(
      [
        { label: 'Verse', bars: bars(4) },
        { label: 'Bridge = 90', bars: [{ chords: ['F'], time: '3/4' }, { chords: ['G'] }] },
      ] as SongChart['sections'],
      { tempoMarks: true },
    );
    const at = barStarts(t2, 120)[4] + 100;
    const plan = resume(pausePlayhead(play(), at, t2), t2)!;
    expect(plan.countIn).toMatchObject({ bpm: 90, time: '3/4' });
    expect(plan.playhead).toMatchObject({ bar: 4, bpm: 120 });
  });

  it('with no pickup: the song’s leads into bar 1 only', () => {
    expect(resume(pausePlayhead(play(), inBar12, tl))!.countIn.pickup).toBe(0);
  });

  it('only what is paused', () => {
    expect(resume(play())).toBeNull();
    expect(resume(stopPlayhead(play()))).toBeNull();
  });
});
