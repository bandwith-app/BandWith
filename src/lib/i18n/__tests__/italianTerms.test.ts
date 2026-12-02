/**
 * One name per thing in the Italian app, as the Academy and the handbook use
 * it: the input list stays "input list" (the label on the rider), and the
 * band fund is the "cassa" of the band. Written after Wave 1 shipped "lista
 * canali" and "Fondo band" next to "Input list" and "Cassa della band".
 */
import { describe, it, expect } from 'vitest';
import itDict from '../locales/it';

const TERMS: { en: RegExp; it: RegExp }[] = [
  { en: /input list/i, it: /input list/i },
  { en: /band fund/i, it: /cassa/i },
  // Wave 2: a musician's payout statement is an "estratto" everywhere (sheet, button, PDF).
  { en: /statement/i, it: /estratt/i },
];

describe('Italian keeps one term per thing', () => {
  it.each(TERMS)('$en → $it', ({ en, it: term }) => {
    const off = Object.entries(itDict as Record<string, string>)
      .filter(([k]) => en.test(k))
      .filter(([, v]) => !term.test(v))
      .map(([k, v]) => `${k} → ${v}`);
    expect(off).toEqual([]);
  });
});
