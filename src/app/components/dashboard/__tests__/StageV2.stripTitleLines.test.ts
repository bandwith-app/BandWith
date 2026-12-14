import { describe, it, expect } from 'vitest';
import { stripTitleLines } from '../StageV2';

describe('stripTitleLines: lines the Live strip title may take (12-14)', () => {
  it('a narrow strip (under 320 px: the closed Duo on its side) gives the title a third line, there is room below', () => {
    // "AIN'T NO MOUNTAIN HIGH ENOUGH" at 14 px needed 3 lines in 117 px and was cut with an ellipsis.
    expect(stripTitleLines(117)).toBe(3);
    expect(stripTitleLines(319)).toBe(3);
  });

  it('wider strips keep two lines (phones: the lyrics need the height)', () => {
    expect(stripTitleLines(320)).toBe(2);
    expect(stripTitleLines(600)).toBe(2);
  });

  it('not measured yet: two', () => {
    expect(stripTitleLines(0)).toBe(2);
  });
});
