import { describe, expect, it } from 'vitest';
import { asLineTiming, liveLines, lyricsHash, validLineTiming } from '../lineTiming';
import { meterOf } from '../meter';
import { barsPerLineEstimate, timingFromLineBars, tapLines, tapReducer, ticksOfMs, timingFromTaps, TAP_START, type TapClock } from '../syncLines';
import { chartSong, introRowTwice, rowAboveEachLine, rowThenLines } from '../__fixtures__/liveReadySongs';
import { buildTimeline } from '../playhead';

// Live-ready songs, part 3 (docs/plans/live-ready-songs.md §5): Sync lines.
const fourFour = meterOf('4/4');
const clock = (over: Partial<TapClock> = {}): TapClock => ({ bpm: 120, meter: fourFour, firstDownbeatMs: 1000, tempo: null, ...over });

describe('Sync lines: which lines are tapped', () => {
  it('a chord row with sung lines after it starts with them (not tapped); an instrumental row is tapped', () => {
    // Ferry Lights: row, 4 sung, row, 2 sung.
    expect(tapLines(rowThenLines.lyrics).map((x) => x.line)).toEqual([1, 2, 3, 4, 6, 7]);
    // Montauk Highway: intro row (instrumental), verse row + 2 sung, outro row (instrumental).
    expect(tapLines(introRowTwice.lyrics).map((x) => x.line)).toEqual([0, 2, 3, 4]);
    expect(tapLines(introRowTwice.lyrics).map((x) => x.row)).toEqual([true, false, false, true]);
    // A row above each line: only the sung lines.
    expect(tapLines(rowAboveEachLine.lyrics).map((x) => x.line)).toEqual([1, 3, 5, 7]);
  });

  it('no lyrics: nothing to tap', () => {
    expect(tapLines('')).toEqual([]);
    expect(tapLines(null)).toEqual([]);
  });
});

describe('Sync lines: a tap on the track → ticks from bar 1', () => {
  it('one tempo: from bar 1, a tick a beat (4/4 at 120: 500 ms)', () => {
    expect(ticksOfMs(3000, clock())).toBe(4);
    expect(ticksOfMs(1000, clock())).toBe(0);
    // Before bar 1 (a pickup): negative.
    expect(ticksOfMs(500, clock())).toBe(-1);
    // No bar 1 set: the file's start.
    expect(ticksOfMs(2000, clock({ firstDownbeatMs: null }))).toBe(4);
  });

  it('6/8: three ticks a counted beat', () => {
    // 6/8 at 60 (dotted quarter): a tick is 1000/3 ms, a bar 2 s.
    expect(ticksOfMs(2000, clock({ bpm: 60, meter: meterOf('6/8'), firstDownbeatMs: 0 }))).toBeCloseTo(6, 6);
  });

  it('a tempo map: the beats the track plays', () => {
    // 120 from bar 1 at 1 s, 60 from 5 s: 5 s is 8 beats in, 7 s two more.
    const tempo = { segments: [{ at: 1000, bpm: 120 }, { at: 5000, bpm: 60 }] };
    expect(ticksOfMs(5000, clock({ tempo }))).toBeCloseTo(8, 6);
    expect(ticksOfMs(7000, clock({ tempo }))).toBeCloseTo(10, 6);
    // Before bar 1: at the first tempo.
    expect(ticksOfMs(500, clock({ tempo }))).toBeCloseTo(-1, 6);
  });
});

describe('Sync lines: taps → line_timing', () => {
  it('stores ticks for every line; a row with sung lines after it takes their first one', () => {
    // Verse lines every 4 s (8 ticks) from bar 1, the chorus 2 s after the verse's last line.
    const taps = [1000, 5000, 9000, 13000, 17000, 21000];
    const t = timingFromTaps(rowThenLines.lyrics, taps, clock())!;
    expect(t.mode).toBe('tap');
    expect(t.hash).toBe(lyricsHash(rowThenLines.lyrics));
    expect(t.at).toEqual([0, 0, 8, 16, 24, 32, 32, 40]);
    expect(validLineTiming(t, rowThenLines.lyrics)).not.toBeNull();
    expect(t.at).toHaveLength(liveLines(rowThenLines.lyrics).length);
  });

  it('an instrumental row is tapped like a line', () => {
    const t = timingFromTaps(introRowTwice.lyrics, [1000, 9000, 13000, 17000], clock())!;
    // intro row, verse row (= its first sung line), 2 sung, outro row.
    expect(t.at).toEqual([0, 16, 16, 24, 32]);
  });

  it('a tap earlier than the one before (a slip) is moved to it, so the lines stay in order', () => {
    const t = timingFromTaps(rowThenLines.lyrics, [1000, 5000, 4000, 13000, 17000, 21000], clock())!;
    expect(t.at.slice(1, 4)).toEqual([0, 8, 8]);
    expect(validLineTiming(t, rowThenLines.lyrics)).not.toBeNull();
  });

  it('incomplete taps, or no tempo: nothing to save', () => {
    expect(timingFromTaps(rowThenLines.lyrics, [1000, 5000], clock())).toBeNull();
    expect(timingFromTaps(rowThenLines.lyrics, [1000, 5000, 9000, 13000, 17000, 21000], clock({ bpm: 0 }))).toBeNull();
  });

  it('a pickup line far before bar 1 is kept at the earliest stored tick (a bar of ticks × 15 beats)', () => {
    const t = timingFromTaps(rowThenLines.lyrics, [0, 5000, 9000, 13000, 17000, 21000], clock({ firstDownbeatMs: 60_000 }))!;
    expect(t.at[0]).toBe(-60);
    expect(validLineTiming(t, rowThenLines.lyrics)).not.toBeNull();
  });
});

describe('Sync lines: tapping along', () => {
  it('a tap marks the next line; Undo takes the last back; Back 5 s drops the taps after where the track goes back to', () => {
    let s = TAP_START;
    s = tapReducer(s, { type: 'tap', ms: 1000, total: 3 });
    s = tapReducer(s, { type: 'tap', ms: 4000, total: 3 });
    s = tapReducer(s, { type: 'tap', ms: 8000, total: 3 });
    // All lines tapped: more taps are ignored.
    s = tapReducer(s, { type: 'tap', ms: 9000, total: 3 });
    expect(s.taps).toEqual([1000, 4000, 8000]);
    s = tapReducer(s, { type: 'undo' });
    expect(s.taps).toEqual([1000, 4000]);
    s = tapReducer(s, { type: 'back', to: 3500 });
    expect(s.taps).toEqual([1000]);
    s = tapReducer(s, { type: 'reset' });
    expect(s.taps).toEqual([]);
  });
});

describe('Sync lines: bars per line, without a track', () => {
  it('pre-filled from the estimate: a row with sung lines after it takes no bars of its own', () => {
    expect(barsPerLineEstimate({ lyrics: rowThenLines.lyrics, bpm: 120 })).toEqual([0, 2, 2, 2, 2, 0, 2, 2]);
    // The intro row plays its 4 bars twice; the outro its 2 bars three times.
    expect(barsPerLineEstimate({ lyrics: introRowTwice.lyrics, bpm: 110 })).toEqual([8, 0, 2, 2, 6]);
  });

  it('a song with a chord chart: the bars Live places each line on today, not a flat guess', () => {
    // Three verse lines over the chart's 4 verse bars, the chorus line over its 2.
    const lyrics = '# Verse\nQueens Boulevard at seven\nEverybody on the train\nDoors are closing\n# Chorus\nRide on ride on';
    const tl = buildTimeline({ lyrics, bpm: 120, chart: chartSong.chart })!;
    expect(tl.source).toBe('chart');
    expect(barsPerLineEstimate({ lyrics, bpm: 120, chart: chartSong.chart })).toEqual([1, 1, 1, 2]);
  });

  it('saved bars per line read back whole, a row with no bars of its own included (to edit them again)', () => {
    const bars = [0, 2, 2, 2, 3, 0, 2, 4];
    const t = timingFromLineBars(rowThenLines.lyrics, bars, fourFour);
    expect(t.at).toEqual([0, 0, 8, 16, 24, 36, 36, 44]);
    const back = asLineTiming(JSON.parse(JSON.stringify(t)))!;
    expect(back.bars).toEqual(bars);
    expect(validLineTiming(back, rowThenLines.lyrics)).not.toBeNull();
  });
});
