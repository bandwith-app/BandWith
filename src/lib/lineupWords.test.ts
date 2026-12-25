import { describe, expect, it } from 'vitest';
import { t } from '@/lib/i18n';
import { lineupWords } from './lineupWords';

describe('who plays, in words', () => {
  it('names one, two and three', () => {
    expect(lineupWords(t, 1, 5)).toBe('Solo · 1 musician');
    expect(lineupWords(t, 2, 5)).toBe('Duo · 2 musicians');
    expect(lineupWords(t, 3, 3)).toBe('Trio · 3 musicians');
  });
  it('is the full band only when everybody plays', () => {
    expect(lineupWords(t, 5, 5)).toBe('Full band · 5 musicians');
    expect(lineupWords(t, 4, 5)).toBe('4 musicians');
  });
});
