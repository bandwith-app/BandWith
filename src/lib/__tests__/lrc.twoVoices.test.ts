/**
 * A song timed by a .lrc file with two voices lit together (hub, 12-22): what each knows
 * about the lines (`from`, `ms`; `over`) stays, whatever changes on the song afterwards.
 */
import { describe, expect, it } from 'vitest';
import { asLineTiming, validLineTiming, type LineTiming } from '../lineTiming';
import { carryLineTiming, overKept } from '../lineTimingCarry';
import { lrcPlacedAgain, timingFromLineTimes } from '../lrc';
import { meterOf } from '../meter';
import { moveLines, timingFromTaps } from '../syncLines';

const WORDS = '# Verse\n{v2}Lanterns on the water{/v2}\nCounting every train\n{v2}Hold the light{/v2}\nTill the morning';
const TIMES = { lyrics: 'Lanterns on the water\nCounting every train\nHold the light\nTill the morning', ms: [2000, 5000, 8000, 12000] };
const CLOCK = { bpm: 120, meter: meterOf('4/4'), firstDownbeatMs: null, tempo: null };
const ROW = { bpm: 120, time_signature: '4/4', chord_chart: null, audio_url: 'song-files/b/a.mp3', tempo_map: null, first_downbeat_ms: null };
const OVER: [number, number][] = [[0, 32], [2, 3]];
const timed = (): LineTiming => ({ ...timingFromLineTimes(TIMES, WORDS, CLOCK)!.timing, over: OVER });

describe('a .lrc song with two voices together', () => {
  it('saved and read back: the file’s times and the pairs', () => {
    const t = timed();
    expect(asLineTiming(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(validLineTiming(t, WORDS)).toMatchObject({ from: 'lrc', ms: TIMES.ms, over: OVER });
  });

  it('a word changed: all of it follows the lines', () => {
    const next = WORDS.replace('Counting every train', 'Counting every ferry');
    const { timing, retap } = carryLineTiming(WORDS, next, timed())!;
    expect(retap).toEqual([]);
    expect(validLineTiming(timing, next)).toMatchObject({ at: timed().at, from: 'lrc', ms: TIMES.ms, over: OVER });
  });

  it('a line added between the two of a pair: only that pair goes', () => {
    const next = WORDS.replace('Counting every train', 'A brand new line\nCounting every train');
    expect(carryLineTiming(WORDS, next, timed())!.timing).toMatchObject({ from: 'lrc', ms: [2000, 3500, 5000, 8000, 12000], over: [[3, 3]] });
  });

  it.each([
    ['the BPM', { bpm: 90 }],
    ['bar 1', { first_downbeat_ms: 1000 }],
    ['the meter', { time_signature: '6/8' }],
  ])('%s changed: the lines are placed again, the pairs stay', (_what, change) => {
    const t = timed();
    const placed = lrcPlacedAgain(t, ROW, { ...ROW, ...change })!;
    expect(placed.at).not.toEqual(t.at);
    expect(placed).toMatchObject({ from: 'lrc', ms: TIMES.ms, over: OVER });
  });

  it('all the lines moved, then the BPM changed: the lines stay where they were moved to', () => {
    const moved = moveLines(timed(), 500, CLOCK);
    expect(moved).toMatchObject({ from: 'lrc', ms: [2500, 5500, 8500, 12500], over: OVER });
    const placed = lrcPlacedAgain(moved, ROW, { ...ROW, bpm: 60 })!;
    expect(placed.at).toEqual([2.5, 5.5, 8.5, 12.5]);
    expect(placed.over).toEqual(OVER);
  });
});

describe('a .lrc read over a song with pairs on', () => {
  it('the pairs stay, as after new taps: the lines are the same two', () => {
    const tapped = { ...timingFromTaps(WORDS, [1000, 4000, 7000, 11000], CLOCK)!, over: OVER };
    expect(overKept(tapped, WORDS, WORDS)).toEqual({ over: OVER });
  });

  it('new words with it: a pair whose lines are gone goes, one still there stays', () => {
    const next = WORDS.replace('{v2}Lanterns on the water{/v2}', '{v2}Something else entirely{/v2}');
    expect(overKept(timed(), WORDS, next)).toEqual({ over: [[2, 3]] });
  });

  it('the file’s words have no voices: no pair can be on', () => {
    expect(overKept(timed(), WORDS, TIMES.lyrics)).toEqual({});
  });
});
