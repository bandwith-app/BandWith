// Eighth walk A1: six times ran into each other in larger text and in German at 320.
import { describe, expect, it } from 'vitest';
import { dayColumn } from '../dayColumns';

/** How many columns the row makes: as the grid's auto-fill does it, never more than three. */
const columns = (width: number, gap: number, words: string[], scale: number) => {
  const min = Math.min(width, Math.max(width * 0.3, dayColumn(words) * scale));
  return Math.floor((width + gap) / (min + gap));
};
const en = ['LOAD-IN', 'SOUNDCHECK', 'DOORS', 'SHOW', 'END', 'CURFEW', '11:30 PM'];
const de = ['AUFBAU', 'SOUNDCHECK', 'EINLASS', 'SHOW', 'ENDE', 'SPERRSTUNDE', '23:30'];

describe('the columns of a day of more than four times', () => {
  it('three where they fit, as before', () => {
    expect(columns(326, 8, en, 1)).toBe(3);
    expect(columns(256, 4, en, 1)).toBe(3);
    expect(columns(256, 4, de, 1)).toBe(3);
  });
  it('two, then one, when the text needs it', () => {
    expect(columns(256, 4, de, 1.3)).toBe(2);
    expect(columns(326, 8, en, 2)).toBe(2);
    expect(columns(256, 4, de, 2)).toBe(1);
  });
  it('each column holds the longest word', () => {
    for (const [width, scale] of [[256, 1.3], [326, 1.3], [326, 2], [450, 2]] as const) {
      const n = columns(width, 8, de, scale);
      expect((width - (n - 1) * 8) / n).toBeGreaterThanOrEqual(11 * 7.2 * scale);
    }
  });
});
