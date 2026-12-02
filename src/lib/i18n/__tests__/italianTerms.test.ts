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
  // Wave 3: the band's template is the "rider della band", a mix is a "mix monitor" and a wedge a "spia".
  { en: /band rider/i, it: /rider della band/i },
  { en: /monitor mix/i, it: /mix monitor/i },
  { en: /wedge/i, it: /spi[ae]/i },
  // The final balance's numbered document is a "richiesta di saldo", never a "fattura" (decision D6).
  { en: /^invoice\b/i, it: /richiest/i },
  { en: /year-end/i, it: /fine anno/i },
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
