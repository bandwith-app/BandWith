import { describe, expect, it } from 'vitest';
import { followScrollTop } from '../StageFollow';

/** The lit line is whole while it is lit (largest text: a line can be nearly as tall as the room, or taller). */
describe('where the follow scroll puts a tall line', () => {
  const top = (o: Partial<Parameters<typeof followScrollTop>[0]>) => followScrollTop({ target: 500, targetHeight: 100, row: null, cover: 0, height: 600, ...o });

  it('a third of the way down, as ever, when it fits there', () => {
    expect(top({})).toBe(300);
  });
  it('higher when its end would be under the edge', () => {
    // A third down would put 178 px of line at 81 of 243: its end goes to the edge instead.
    expect(top({ targetHeight: 178, height: 243 })).toBe(500 + 178 + 8 - 243);
  });
  it('taller than the room: its start is what is read, under what is pinned', () => {
    expect(top({ targetHeight: 400, height: 243 })).toBe(500);
    expect(top({ targetHeight: 400, height: 243, cover: 40 })).toBe(460);
  });
});
