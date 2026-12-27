import { describe, expect, it } from 'vitest';
import { lastNights, nextNight } from '../nextNight';

/** Saturday, January 9, 2027, half past midnight in New York. */
const at = (clock: string) => new Date(`2027-01-09T${clock}:00`);
const weekly = (event_date: string, rule: object = {}, more: object = {}) => ({ event_date, start_time: '20:00', end_time: '23:00', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, ...rule }, ...more });

describe('nextNight: the night an event counts on, now', () => {
  it.each([
    ['its own day, ahead', { event_date: '2027-02-05' }, '2027-02-05'],
    ['today', { event_date: '2027-01-09' }, '2027-01-09'],
    ['gone by', { event_date: '2027-01-08', start_time: '20:00', end_time: '23:00' }, null],
    ['no day yet', { event_date: null }, ''],
    ['begun weeks ago, every Tuesday', weekly('2026-12-01'), '2027-01-12'],
    ['every Tuesday, next one called off', weekly('2026-12-01', { skip_dates: ['2027-01-12'] }), '2027-01-19'],
    ['starts later, its first night called off', weekly('2027-01-12', { skip_dates: ['2027-01-12'] }), '2027-01-19'],
    ['a series that ended', weekly('2026-11-03', { until: '2026-12-29' }), null],
    ['a series whose nights are used up', weekly('2026-11-03', { count: 2 }), null],
    ['no repeat rule: its own day', { event_date: '2026-12-01', is_recurring: true, recurrence_rule: null }, null],
  ] as [string, object, string | null][])('%s', (_, e, night) => {
    expect(nextNight(e, at('12:00'))).toBe(night);
  });

  it('last night’s, still on past midnight; over, the one after', () => {
    const late = weekly('2026-12-04', {}, { start_time: '22:00', end_time: '01:30' });
    expect(nextNight(late, at('00:30'))).toBe('2027-01-08');
    expect(nextNight(late, at('02:00'))).toBe('2027-01-15');
    const once = { event_date: '2027-01-08', start_time: '22:00', end_time: '01:30' };
    expect(nextNight(once, at('00:30'))).toBe('2027-01-08');
    expect(nextNight(once, at('02:00'))).toBeNull();
  });

  it('a day alone counts from its noon; a list’s own words for the fields', () => {
    expect(nextNight({ date: '2026-12-01T00:00:00', time: '19:00', endTime: '21:00', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } }, '2027-01-09')).toBe('2027-01-12');
  });

  it('last night’s shows, what repeats too, on that night', () => {
    const rows = [
      { id: 'once', event_date: '2027-01-08' },
      { id: 'every Friday', ...weekly('2026-12-04') },
      { id: 'first of many', ...weekly('2027-01-08') },
      { id: 'called off', ...weekly('2026-12-04', { skip_dates: ['2027-01-08'] }) },
      { id: 'ended', ...weekly('2026-12-04', { until: '2027-01-01' }) },
      { id: 'Tuesdays', ...weekly('2026-12-01') },
      { id: 'tonight', event_date: '2027-01-09' },
      { id: 'no day', event_date: null },
    ];
    expect(lastNights(rows, at('09:00')).map((e) => [e.id, e.event_date])).toEqual([['once', '2027-01-08'], ['every Friday', '2027-01-08'], ['first of many', '2027-01-08']]);
  });
});
