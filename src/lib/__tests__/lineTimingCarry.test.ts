/**
 * Case 40 (12-20 feedback, DF9): I correct one word of the lyrics and every
 * line timing was dropped (the timing carries a hash of the words). Now the
 * timing follows the lines: a line that is still there (or only had a word
 * changed) keeps its time; a line that is new gets one in between and is
 * named, so I tap just that one again.
 */
import { describe, it, expect } from 'vitest';
import { carryLineTiming } from '../lineTimingCarry';
import { liveLines, timingFromBars, validLineTiming, type LineTiming } from '../lineTiming';
import { rowThenLines } from '../__fixtures__/liveReadySongs';

const LYRICS = rowThenLines.lyrics;
// Verse row, 4 sung lines, chorus row, 2 sung lines: 8 lines in liveLines order.
const tapped: LineTiming = {
  v: 1,
  hash: '',
  at: [0, 0, 8, 16, 24, 32, 32, 40],
  mode: 'tap',
};
const timing = (): LineTiming => ({ ...tapped, hash: validHash() });
const validHash = () => {
  // The hash of the words as saved (validLineTiming checks it).
  const t = timingFromBars(LYRICS, [0, 2, 2, 2, 2, 0, 2, 2], 4);
  return t.hash;
};

describe('carryLineTiming (case 40)', () => {
  it('the fixture timing is valid for the saved words', () => {
    expect(validLineTiming(timing(), LYRICS)).not.toBeNull();
  });

  it('one word changed: every line keeps its time, nothing to tap again', () => {
    const edited = LYRICS.replace('Every horn a little louder', 'Every bell a little louder');
    const res = carryLineTiming(LYRICS, edited, timing())!;
    expect(res).not.toBeNull();
    expect(res.retap).toEqual([]);
    expect(res.timing.at).toEqual(tapped.at);
    expect(res.timing.mode).toBe('tap');
    // Valid for the new words: Live keeps following them.
    expect(validLineTiming(res.timing, edited)).not.toBeNull();
  });

  it('chords changed only: the same timing, nothing to tap again', () => {
    const edited = LYRICS.replace('♪ [Am] [F] [C] [G]', '♪ [Am] [F] [C] [E]');
    const res = carryLineTiming(LYRICS, edited, timing())!;
    expect(res.retap).toEqual([]);
    expect(res.timing.at).toEqual(tapped.at);
  });

  it('a line added: the others keep their time; the new one gets a time in between and is named', () => {
    const edited = LYRICS.replace('Calling everyone I know', 'Calling everyone I know\nOne more for the road');
    const res = carryLineTiming(LYRICS, edited, timing())!;
    const lines = liveLines(edited);
    expect(lines).toHaveLength(9);
    const added = lines.findIndex((l) => l.text === 'One more for the road');
    expect(res.retap).toEqual([added]);
    // The lines around it are where they were.
    expect(res.timing.at[added - 1]).toBe(24);
    expect(res.timing.at[added + 1]).toBe(32);
    expect(res.timing.at[added]).toBeGreaterThanOrEqual(24);
    expect(res.timing.at[added]).toBeLessThanOrEqual(32);
    expect(validLineTiming(res.timing, edited)).not.toBeNull();
    expect(res.timing.retap).toEqual([added]);
  });

  it('a line removed: the rest keep their time, nothing to tap again', () => {
    const edited = LYRICS.replace('Staten Island fading slow\n', '');
    const res = carryLineTiming(LYRICS, edited, timing())!;
    expect(res.retap).toEqual([]);
    expect(res.timing.at).toEqual([0, 0, 16, 24, 32, 32, 40]);
    expect(validLineTiming(res.timing, edited)).not.toBeNull();
  });

  it('two lines replaced by three: the three are named to tap again', () => {
    const edited = LYRICS.replace('Staten Island fading slow\nEvery horn a little louder', 'New line one\nNew line two\nNew line three');
    const res = carryLineTiming(LYRICS, edited, timing())!;
    const lines = liveLines(edited);
    const named = res.retap.map((i) => lines[i].text);
    expect(named).toEqual(['New line one', 'New line two', 'New line three']);
    expect(validLineTiming(res.timing, edited)).not.toBeNull();
  });

  it('bars per line: the bars follow their lines, a new line gets 2 bars and is named', () => {
    const bars = [0, 2, 3, 2, 4, 0, 2, 2];
    const saved = timingFromBars(LYRICS, bars, 4);
    const edited = LYRICS.replace('Calling everyone I know', 'Calling everyone I know\nOne more for the road');
    const res = carryLineTiming(LYRICS, edited, saved)!;
    expect(res.timing.mode).toBe('bars');
    expect(res.timing.bars).toEqual([0, 2, 3, 2, 4, 2, 0, 2, 2]);
    expect(res.retap).toEqual([5]);
    expect(validLineTiming(res.timing, edited)).not.toBeNull();
  });

  it('no timing, or one made for other words: nothing to carry', () => {
    expect(carryLineTiming(LYRICS, LYRICS + '\nx', null)).toBeNull();
    expect(carryLineTiming(LYRICS, LYRICS + '\nx', { ...timing(), hash: 'deadbeef' })).toBeNull();
  });

  it('every line replaced: nothing is kept (a new song)', () => {
    expect(carryLineTiming(LYRICS, 'Something else entirely\nAnd another', timing())).toBeNull();
  });

  it('every line written anew, same number of lines: nothing is kept (review 12-21 M4)', () => {
    const n = liveLines(LYRICS).length;
    const other = Array.from({ length: n }, (_, i) => `Brand new words number ${i} over the bridge`).join('\n');
    expect(carryLineTiming(LYRICS, other, timing())).toBeNull();
  });

  it('a line added above the first one never gets a time before the start (review 12-21 L1)', () => {
    const first = liveLines(LYRICS)[0].text;
    const edited = LYRICS.replace(first, `A brand new opening line\n${first}`);
    const res = carryLineTiming(LYRICS, edited, timing());
    if (res) expect(Math.min(...res.timing.at)).toBeGreaterThanOrEqual(0);
  });
});
