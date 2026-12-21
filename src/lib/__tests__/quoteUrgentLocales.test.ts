/**
 * Final audit 12-20 (LOW): the quote editor's new strings, French with tu
 * (like the rest of fr.ts) and Brazilian Portuguese with você (pt.ts), not
 * vous and European Portuguese ("está a editar", "o seu", "por isso").
 */
import { describe, expect, it } from 'vitest';
import fr from '@/lib/i18n/locales/fr';
import pt from '@/lib/i18n/locales/pt';

const KEYS = [
  'You are editing {current}. Keep editing, or discard your changes and open {next}.',
  'You are writing a new quote. Keep editing, or discard it and open {next}.',
  'Your fee stays. This lineup comes to {amount}.',
  'This editor was showing another quote, so nothing was saved. Open the quote and make your change again.',
];

describe('the quote editor in French and Portuguese', () => {
  it('French says tu', () => {
    for (const k of KEYS) {
      const s = (fr as Record<string, string>)[k];
      expect(s, k).toBeTruthy();
      expect(s, k).not.toMatch(/\bvous\b|\bvotre\b|\bvos\b|\bouvrez\b|\bcontinuez\b|\brefaites\b|\bmodifiez\b|\brédigez\b/i);
    }
  });
  it('Portuguese is Brazilian', () => {
    for (const k of KEYS) {
      const s = (pt as Record<string, string>)[k];
      expect(s, k).toBeTruthy();
      expect(s, k).not.toMatch(/\bestá a \w+r\b|\ba editar\b|\bo seu\b|mantém-se|\bpor isso\b|\bti\b|\bteus?\b/i);
    }
  });
});
