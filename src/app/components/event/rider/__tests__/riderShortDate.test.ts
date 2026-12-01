import { describe, it, expect, afterEach } from 'vitest';
import { shortDate } from '../RiderParts';
import { setLocalePref } from '@/lib/i18n';

const setLocale = (l: 'en' | 'it') => void setLocalePref(l);

/**
 * The rider's dates ("Sent Nov 19", the venue's answer, the gigs on the band
 * rider) are American in English, like the rest of the gig page ("DEC 6").
 * Other languages keep their own order.
 */
afterEach(() => setLocale('en'));

describe('rider short dates', () => {
  it('English: month first', () => {
    setLocale('en');
    expect(shortDate('2026-12-06T12:00:00')).toBe('Dec 6');
    expect(shortDate('2026-11-19T12:00:00')).toBe('Nov 19');
  });

  it('Italian: day first', () => {
    setLocale('it');
    expect(shortDate('2026-12-06T12:00:00')).toBe('6 dic');
  });

  it('no date, no text', () => {
    expect(shortDate(null)).toBe('');
  });
});
