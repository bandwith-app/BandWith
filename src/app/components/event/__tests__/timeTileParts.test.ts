import { describe, it, expect, afterEach } from 'vitest';
import { formatTime12, timeTileParts } from '../format';
import { setLocalePref } from '@/lib/i18n';

const setLocale = (l: 'en' | 'it') => void setLocalePref(l);

/**
 * Part U · U1.8: one time format per language on the event page. The hero
 * ("9 PM–11:30 PM") and the Load in / Soundcheck / Show tiles use the same clock.
 */
afterEach(() => setLocale('en'));

describe('time tiles follow the page clock', () => {
  it('English: 12-hour digits with AM/PM as the suffix, like the hero', () => {
    setLocale('en');
    expect(timeTileParts(formatTime12('17:00'))).toEqual(['5:00', 'PM']);
    expect(timeTileParts(formatTime12('18:30'))).toEqual(['6:30', 'PM']);
    expect(timeTileParts(formatTime12('00:15'))).toEqual(['12:15', 'AM']);
  });

  it('24-hour languages keep 24-hour digits and no suffix', () => {
    setLocale('it');
    expect(formatTime12('17:00')).toBe('17:00');
    expect(timeTileParts(formatTime12('17:00'))).toEqual(['17:00', '']);
  });

  it('words (TBD) pass through', () => {
    expect(timeTileParts('TBD')).toEqual(['TBD', '']);
  });
});
