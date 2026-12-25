import { describe, expect, it } from 'vitest';
import { readPhrase } from './phrase';
import { asPhrase, layRhythm, readRhythm, rhythmLen, sayRhythm, tooDense, writeRhythm } from './rhythm';
describe('rhythm', () => {
  it('reads what it writes', () => { for (const x of ['8 4', '4. 8~ 2', '8t 8t 8t 4r', '16 16 8 1', '8r 8 4']) expect(writeRhythm(readRhythm(x))).toBe(x); expect(readRhythm('x 3 8q')).toEqual([]); expect(writeRhythm([])).toBeUndefined(); expect(readRhythm(undefined)).toEqual([]); });
  it('counts', () => { expect(rhythmLen(readRhythm('4. 8 2'))).toBe(48); expect(rhythmLen(readRhythm('8t 8t 8t'))).toBe(12); expect(rhythmLen(readRhythm('8 4'))).toBe(18); expect(sayRhythm(readRhythm('8 4.r'))).toBe('eighth, dotted quarter rest'); });
  it('joins inside a beat only', () => {
    expect(layRhythm(readRhythm('8 8 8 8')).at.map((a) => a.beam)).toEqual([1, 0, 1, 0]); expect(layRhythm(readRhythm('8 4 8')).at.some((a) => a.joined)).toBe(false);
    expect(layRhythm(readRhythm('16 16 8')).at.map((a) => a.beam)).toEqual([2, 1, 0]); expect(layRhythm(readRhythm('8. 16')).at[1].hook).toBe(-1); expect(layRhythm(readRhythm('8 8 8'), 18).at.map((a) => a.beam)).toEqual([1, 1, 0]);
    expect(layRhythm(readRhythm('8t 8t 8t 8t 8t 8t')).triplets).toHaveLength(2);
  });
  it('knows when it needs a staff', () => { expect(tooDense(readRhythm('8 8 8 8 8 8 8 8'))).toBe(false); const d = Array(16).fill('16').join(' '); expect(tooDense(readRhythm(d))).toBe(true); const p = asPhrase(readRhythm('4. 8~ 2'), { bars: 1, beats: 4, type: 4, fifths: 0, clef: 'G' }); expect(readPhrase(p.xml)!.notes.map((n) => [n.t, n.len])).toEqual([[0, 18], [18, 30]]); });
});
