import { describe, expect, it } from 'vitest';
import { cardTop } from '../StageSetlist';

/** "End of the setlist" over the song: always whole on the screen, clear of the lit line where there is room. */
describe('cardTop', () => {
  it('lies at the foot of the song', () => {
    expect(cardTop(600, 100)).toBe(492);
    expect(cardTop(600, 100, { top: 200, bottom: 260 })).toBe(492);
  });
  it('goes to the top when the lit line is at the foot', () => {
    expect(cardTop(600, 100, { top: 520, bottom: 590 })).toBe(0);
  });
  it('is whole when the line and the card have no room for both', () => {
    for (const [room, card, lit] of [[300, 200, { top: 40, bottom: 260 }], [240, 180, { top: -100, bottom: 500 }], [150, 180, { top: 20, bottom: 90 }]] as const) {
      const top = cardTop(room, card, lit);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThanOrEqual(Math.max(0, room - card));
    }
  });
});
