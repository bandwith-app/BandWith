import { describe, expect, it } from 'vitest';
import { setLocalePref } from '@/lib/i18n';
import { clockLabel, clockRange } from '@/lib/clock';

/** One clock per language (Part U · U1.8): the US demo and every English screen read 7 PM, not 19:00. */
describe('clock', () => {
  it('English: 12-hour, no leading zero, minutes only when there are some', () => {
    expect(clockLabel('19:00')).toBe('7 PM');
    expect(clockLabel('19:30:00')).toBe('7:30 PM');
    expect(clockLabel('00:30')).toBe('12:30 AM');
    expect(clockLabel('12:00')).toBe('12 PM');
    expect(clockLabel('8 PM')).toBe('8 PM');
    expect(clockLabel('9:30pm')).toBe('9:30 PM');
    expect(clockLabel('TBD')).toBe('');
    expect(clockLabel('7')).toBe('');
    expect(clockLabel(null)).toBe('');
    expect(clockRange('19:00', '22:00')).toBe('7 PM–10 PM');
    expect(clockRange('20:30', null)).toBe('8:30 PM');
    expect(clockRange(null, '22:00')).toBe('');
  });

  it('other languages: 24-hour, two digits', () => {
    void setLocalePref('it');
    try {
      expect(clockLabel('9:05')).toBe('09:05');
      expect(clockLabel('8 PM')).toBe('20:00');
      expect(clockRange('19:00:00', '22:00:00')).toBe('19:00–22:00');
    } finally {
      void setLocalePref('en');
    }
  });
});
