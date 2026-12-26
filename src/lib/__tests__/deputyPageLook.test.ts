// The last look before 2.0 (12-26): the sub's page speaks like the client's and the
// contract's. Black card, lime only for the answer, hours as the app says them.
import { describe, it, expect } from 'vitest';
import page from '../../deputy.ts?raw';
import { DEPUTY_STRINGS, type DeputyLang } from '../../deputy/strings';
import { loadAllDictionaries } from '@/test/dictionaries';

const DICTIONARIES = await loadAllDictionaries();

describe("the sub's reply page", () => {
  it('says the hours in the clock of its language, never 19:00 in English', () => {
    expect(page).toMatch(/const hhmm = [^\n]*formatClock\(v\?\.slice\(0, 5\), lang === 'en'\)/);
  });

  it('has one lime button for the answer, on cards that are not lime', () => {
    expect(page).not.toContain("class: 'card lime'");
    expect(page.match(/a === primary \? 'lime' : 'light'/g)).toHaveLength(2);
    expect(page).toMatch(/class: 'btn light', href: `\$\{APP_URL\}\?deputy=/);
  });

  it("answers in the app's own words, in every language", () => {
    const words = { yes: "I'm in", maybe: 'Not sure yet', no: "I can't", stillOk: 'Still OK', cantNow: "I can't anymore", change: 'Change your answer' } as const;
    for (const lang of Object.keys(DEPUTY_STRINGS) as DeputyLang[]) {
      for (const [key, en] of Object.entries(words) as [keyof typeof words, string][]) {
        const app = lang === 'en' ? en : DICTIONARIES[lang][en];
        expect(DEPUTY_STRINGS[lang][key], `${lang} ${key}`).toBe(app);
      }
    }
  });
});
