import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { slotsFor, SLOTS } from '../src/ui/demos/rehearsals-polls';
import { HERO_UI, pollHeroScreen } from '../src/content/heroUi';
import { pollDays, dayLabel, nyToday } from '../src/content/demoDates';
import { refreshPollDays } from '../src/ui/pollDays';
import { makeTranslator } from '../src/i18n/translate';
import { SAME } from '../src/i18n/same';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';

/**
 * Dates on the site (11-30: the live rehearsal poll showed Tue, Nov 17 when
 * that day had passed). The rehearsal poll is an open poll, so its days are
 * relative: next week's Tuesday, Wednesday and Thursday in New York, vote by
 * the Monday before. They are worked out when the site is built (the HTML, the
 * og card) and again in the browser, so a page built weeks ago still shows
 * days to come. Italian and Spanish format them (Intl), no fixed date keys.
 * Any fixed "Tue, Nov 17" left in site/src or the dictionaries names the right weekday.
 */
const SRC = path.resolve(__dirname, '../src');
const at = (iso: string) => new Date(iso);
const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

describe('the rehearsal poll’s days are next week’s, in New York', () => {
  // Every weekday, a DST change, the turn of the year, and late evening in New York (already the next day in UTC).
  const CLOCKS = [
    '2026-11-30T17:00:00Z', '2026-12-01T17:00:00Z', '2026-12-02T17:00:00Z', '2026-12-03T17:00:00Z',
    '2026-12-04T17:00:00Z', '2026-12-05T17:00:00Z', '2026-12-06T17:00:00Z', '2026-12-31T15:00:00Z',
    '2027-03-14T07:30:00Z', '2027-11-07T05:30:00Z', '2026-12-07T03:00:00Z',
  ];
  for (const c of CLOCKS) {
    it(`on ${c}: vote by next Monday, then Tuesday to Thursday, all ahead`, () => {
      const today = nyToday(at(c));
      const p = pollDays(at(c));
      expect(weekdayOf(p.voteBy)).toBe(1);
      expect(p.days.map(weekdayOf)).toEqual([2, 3, 4]);
      expect(p.days).toEqual([1, 2, 3].map((n) => plusDays(p.voteBy, n)));
      expect(p.voteBy > today, `${p.voteBy} after ${today}`).toBe(true);
      expect(p.voteBy <= plusDays(today, 7)).toBe(true);
    });
  }

  it('uses the New York date, not UTC: Sunday 10 PM in New York is still Sunday', () => {
    expect(nyToday(at('2026-12-07T03:00:00Z'))).toBe('2026-12-06');
    expect(pollDays(at('2026-12-07T03:00:00Z'))).toEqual({ voteBy: '2026-12-07', days: ['2026-12-08', '2026-12-09', '2026-12-10'] });
    expect(pollDays(at('2026-12-31T15:00:00Z'))).toEqual({ voteBy: '2027-01-04', days: ['2027-01-05', '2027-01-06', '2027-01-07'] });
  });

  it('reads the right weekday in English, Italian and Spanish', () => {
    const { voteBy, days } = pollDays(at('2026-11-30T17:00:00Z'));
    expect([voteBy, ...days].map((d) => dayLabel(d))).toEqual(['Mon, Dec 7', 'Tue, Dec 8', 'Wed, Dec 9', 'Thu, Dec 10']);
    expect([voteBy, ...days].map((d) => dayLabel(d, 'it'))).toEqual(['lun 7 dic', 'mar 8 dic', 'mer 9 dic', 'gio 10 dic']);
    expect([voteBy, ...days].map((d) => dayLabel(d, 'es'))).toEqual(['lun 7 dic', 'mar 8 dic', 'mié 9 dic', 'jue 10 dic']);
    expect(pollDays(at('2026-12-31T15:00:00Z')).days.map((d) => dayLabel(d, 'it'))).toEqual(['mar 5 gen', 'mer 6 gen', 'gio 7 gen']);
  });
});

describe('the demo, the hero and the translations use them', () => {
  const clock = at('2026-11-30T17:00:00Z');

  it('the demo’s days: weekday in the page’s language on the pads, the app’s label in the lists', () => {
    expect(slotsFor(clock, 'en').map((s) => [s.day, s.n, s.app])).toEqual([['TUE', 8, 'Tue, Dec 8'], ['WED', 9, 'Wed, Dec 9'], ['THU', 10, 'Thu, Dec 10']]);
    expect(slotsFor(clock, 'it').map((s) => s.day)).toEqual(['MAR', 'MER', 'GIO']);
    expect(SLOTS.map((s) => s.long)).toEqual(pollDays().days.map((d) => dayLabel(d)));
  });

  it('the hero draws the same days and the title fits any week', () => {
    const screen = pollHeroScreen(clock);
    expect(screen).toContain('Extra rehearsal next week');
    expect(screen).toContain('data-poll-iso="2026-12-08">Tue, Dec 8</b>');
    expect(screen).not.toMatch(/wedding/i);
    expect(HERO_UI['rehearsals-polls'].screen).toBe(pollHeroScreen());
    // The alt text names no day: it is read when the days have moved on.
    expect(HERO_UI['rehearsals-polls'].alt).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /);
  });

  it('a page built weeks ago shows days to come once it runs', () => {
    const doc = new JSDOM(`<main>${pollHeroScreen(at('2026-11-02T17:00:00Z'))}</main>`).window.document;
    expect(doc.querySelector('[data-poll-part="label"]')!.textContent).toBe('Tue, Nov 10');
    refreshPollDays(doc, clock);
    expect(doc.querySelector('[data-poll-part="label"]')!.textContent).toBe('Tue, Dec 8');
    expect([...doc.querySelectorAll('[data-poll-part="wd"]')].map((e) => e.textContent)).toEqual(['Tue', 'Wed', 'Thu']);
    expect([...doc.querySelectorAll('[data-poll-part="n"]')].map((e) => e.textContent)).toEqual(['8', '9', '10']);
  });

  it('Italian and Spanish format any day inside the poll’s sentences', () => {
    const it_ = makeTranslator('it', IT, SAME);
    const es_ = makeTranslator('es', ES, SAME);
    expect(it_.text('Wed, Dec 9')).toBe('mer 9 dic');
    expect(it_.text('Sara is done · Tue, Dec 8 and Thu, Dec 10')).toBe('Sara ha finito · mar 8 dic e gio 10 dic');
    expect(es_.text('Lock in Wed, Jan 6')).toBe('Fijar mié 6 ene');
    expect(es_.html('<em class="rtag rtag--lime">Active</em>Vote by Mon, Dec 7, 6:00 PM · 2 of 5 voted')).toBe('<em class="rtag rtag--lime">Activa</em>Vota antes del lun 7 dic, 18:00 · 2 de 5 han votado');
  });

  // CI 11-30 (#403): the build wrote "mar 8 dic" into the page and the demo writes "MIÉ" on its pads; the browser's
  // translator met them without having produced them and counted them as missing.
  it('a day already in the page’s language is not a miss', () => {
    const it_ = makeTranslator('it', IT, SAME);
    const es_ = makeTranslator('es', ES, SAME);
    for (const s of ['mar 8 dic', 'gio 10 dic', 'mer', 'MER', 'GIO']) expect(it_.skip(s), s).toBe(true);
    for (const s of ['mar 8 dic', 'mié 9 dic', 'jue 10 dic', 'MIÉ', 'JUE', 'mié']) expect(es_.skip(s), s).toBe(true);
    // Still English: translated, not skipped.
    expect(es_.skip('Tue, Dec 8')).toBe(false);
    expect(it_.skip('mar 8 diciembre')).toBe(false);
  });

  it('the dictionaries hold no fixed poll day', () => {
    const fixed = /^(Lock in|Sara (is done|can make)|Top pick so far|Now you hold Leo’s phone|Tom voted|Lena P\. voted|<em class="rtag rtag--lime">(Active|Voted)<\/em>Vote by)\b.*\b(Nov|Dec) \d|^(Tue|Wed|Thu), Nov 1[789](<em|, 7:00)|^(Mon|Tue|Wed|Thu), Nov 1[6-9]$/;
    expect(Object.keys(IT).filter((k) => fixed.test(k))).toEqual([]);
    expect(Object.keys(ES).filter((k) => fixed.test(k))).toEqual([]);
  });
});

describe('fixed dates left on the site', () => {
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const EN_WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const LOCAL = {
    it: { wd: ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'], mo: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'] },
    es: { wd: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], mo: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'] },
  };
  const wd = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).getUTCDay();
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = path.join(dir, f);
      return statSync(p).isDirectory() ? sources(p) : /\.ts$/.test(f) ? [p] : [];
    });

  // A file whose story is set in another year says so once: "// Demo year: 2027" (the home's spring wedding).
  it('every "Tue, Nov 17" in the English copy is that weekday (2026 unless a year is written)', () => {
    const re = /\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*, (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2})\b(?:, (\d{4}))?/g;
    const wrong: string[] = [];
    for (const file of sources(SRC)) {
      const src = readFileSync(file, 'utf8');
      const year = Number(/\/\/ Demo year: (\d{4})/.exec(src)?.[1] ?? 2026);
      for (const m of src.matchAll(re)) {
        const is = wd(Number(m[4] ?? year), MONTHS.indexOf(m[2].toLowerCase()), Number(m[3]));
        if (EN_WD.indexOf(m[1].toLowerCase()) !== is) wrong.push(`${path.relative(SRC, file)}: ${m[0]} is a ${EN_WD[is]}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('every "mar 17 nov" in the Italian and Spanish dictionaries is that weekday', () => {
    const wrong: string[] = [];
    for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
      const L = LOCAL[lang];
      const re = new RegExp(`(?<!\\p{L})(${L.wd.join('|')}),? (\\d{1,2}) (${L.mo.join('|')})\\p{L}*(?: (\\d{4}))?`, 'gu');
      for (const v of Object.values(dict)) {
        for (const m of v.matchAll(re)) {
          const is = wd(Number(m[4] ?? 2026), L.mo.indexOf(m[3]), Number(m[2]));
          if (L.wd.indexOf(m[1]) !== is) wrong.push(`${lang}: ${m[0]} is a ${L.wd[is]}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
