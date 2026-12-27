/**
 * Dates and amounts on screen follow the app language; English is American
 * everywhere (one tag, en-US).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { setLocalePref, intlLocale, dateName, localDecimal, clockTime } from '../index';
import { money, moneyShort } from '../../currency';
import { formatQuoteMoney } from '../../services/quoteMath';
import { formatDisplayDate } from '@/app/components/ui/DatePicker';
import { formatContractDate } from '../../services/contracts';

const MAR_20 = new Date(2027, 2, 20); // a Saturday

afterEach(() => setLocalePref('en'));

describe('English', () => {
  it('is American, one tag', () => {
    setLocalePref('en');
    expect(intlLocale()).toBe('en-US');
  });

  it('formats names and amounts as before', () => {
    setLocalePref('en');
    expect(dateName(MAR_20, { month: 'short' })).toBe('Mar');
    expect(dateName(MAR_20, { weekday: 'short' })).toBe('Sat');
    expect(localDecimal('1.5')).toBe('1.5');
    expect(money(1250)).toBe('€1,250');
    expect(moneyShort(13200, 'K')).toBe('€13.2K');
    expect(formatQuoteMoney(1250.5, '€', intlLocale())).toBe('€1,250.50');
  });
});

describe('other languages', () => {
  it('use their own month and weekday names, without the abbreviation dot', () => {
    setLocalePref('fr');
    expect(dateName(new Date(2027, 0, 5), { month: 'short' })).toBe('janv');
    setLocalePref('de');
    expect(dateName(MAR_20, { weekday: 'short' })).toBe('Sa');
    setLocalePref('it');
    expect(dateName(MAR_20, { month: 'short' })).toBe('mar');
  });

  it.each(['de', 'es', 'fr', 'it', 'pt'] as const)('a day in a field and in a document ends without a dot: %s', (lang) => {
    setLocalePref(lang);
    for (let m = 1; m <= 12; m++) {
      const day = `${new Date().getFullYear()}-${String(m).padStart(2, '0')}-05`;
      expect(formatDisplayDate(day, true)).not.toMatch(/\.$/);
      expect(formatDisplayDate(day, true)).toBe(dateName(new Date(`${day}T12:00:00`), { weekday: 'short', month: 'short', day: 'numeric' }));
    }
  });

  it('use their own separators for amounts', () => {
    setLocalePref('it');
    expect(money(12500)).toBe('€12.500');
    expect(moneyShort(13200, 'K')).toBe('€13,2K');
    expect(localDecimal('1.5')).toBe('1,5');
    expect(formatQuoteMoney(12500.5, '€', intlLocale())).toBe('€12.500,50');
  });

  it('keep client documents in English', () => {
    setLocalePref('it');
    expect(formatQuoteMoney(1250.5, '€')).toBe('€1,250.50');
    expect(formatContractDate('2027-03-20')).toBe('Mar 20, 2027');
    expect(formatContractDate('2027-03-20', intlLocale())).toBe('20 mar 2027');
  });
});

describe('the time on a message', () => {
  const MORNING = new Date(2026, 10, 16, 7, 9);
  const EVENING = new Date(2026, 10, 16, 19, 9);
  const clean = (x: string) => x.replace(/\s/g, ' ');

  it('English: a 12-hour time has no leading zero ("07:09 PM" on the gate, 11-29)', () => {
    setLocalePref('en');
    expect(clean(clockTime(MORNING))).toBe('7:09 AM');
    expect(clean(clockTime(EVENING))).toBe('7:09 PM');
    expect(clean(clockTime(new Date(2026, 10, 16, 12, 30)))).toBe('12:30 PM');
  });

  it('the other languages keep their two-digit 24-hour time', () => {
    for (const l of ['it', 'es', 'fr', 'de', 'pt'] as const) {
      setLocalePref(l);
      expect(clockTime(MORNING), l).toBe('07:09');
      expect(clockTime(EVENING), l).toBe('19:09');
    }
  });
});

describe('example names in placeholders', () => {
  it('the English client example is a US name; each language has its own', async () => {
    const dicts = await Promise.all((['it', 'es', 'fr', 'de', 'pt'] as const).map(async (l) => [l, (await import(`../locales/${l}.ts`)).default as Record<string, string>] as const));
    for (const [l, d] of dicts) {
      expect(d['e.g. Rossi / Red Bull'], l).toBeUndefined();
      expect(d['e.g. Miller / Red Bull'], l).toBeTruthy();
      if (l !== 'it') expect(d['e.g. Miller / Red Bull'], l).not.toContain('Rossi');
    }
  });
});

/** The same six are in 341's check for the server (supabase/checks/341_notice_next_night.sql). */
describe('one way to write a day, in the app, the bell and the push', () => {
  const SEP_1 = new Date(2026, 8, 1);
  const DAY = { weekday: 'short', month: 'short', day: 'numeric' } as const;
  it.each([
    ['en', 'Tue, Sep 1'], ['it', 'mar 1 set'], ['es', 'mar, 1 sept'], ['fr', 'mar. 1 sept'], ['de', 'Di., 1. Sept'], ['pt', 'ter., 1 de set'],
  ] as const)('%s: %s', (lang, said) => {
    setLocalePref(lang);
    expect(dateName(SEP_1, DAY)).toBe(said);
    // To someone else, in their language.
    setLocalePref('en');
    expect(dateName(SEP_1, DAY, lang)).toBe(said);
  });

  it('keeps the dot that isn\'t an abbreviation\'s: "Di., 1."', () => {
    setLocalePref('de');
    expect(dateName(SEP_1, { weekday: 'short', day: 'numeric' })).toBe('Di., 1.');
  });
});
