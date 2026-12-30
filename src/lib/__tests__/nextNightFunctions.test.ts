/** The functions' copy of the rule (_shared/next-night.ts) says what the app's says, and the ones that count use it. */
import { describe, expect, it } from 'vitest';
import { countToCome, nextNight as inFunctions, nightIn, nightsBetween, toCome as toComeThere, wallClock } from '../../../supabase/functions/_shared/next-night';
import { nextNight, toCome } from '../nextNight';
import { daysOf } from '../recurrenceSkips';
import sendEmail from '../../../supabase/functions/send-email/index.ts?raw';
import ownerStats from '../../../supabase/functions/owner-stats/index.ts?raw';

const pad = (n: number) => String(n).padStart(2, '0');
const wall = (d: Date) => ({ day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });

describe('the same nights as the app', () => {
  const rules: (object | null)[] = [
    null,
    { frequency: 'weekly', interval: 1 }, { freq: 'WEEKLY', interval: 3 }, { frequency: 'biweekly' }, { frequency: 'biweekly', interval: 4 },
    { frequency: 'monthly', interval: 1 }, { frequency: 'monthly', interval: 5 }, { frequency: 'weekly', interval: 99 }, { frequency: 'daily' }, {},
    { frequency: 'weekly', until: '2027-01-15' }, { frequency: 'weekly', until: '2027-01-15T10:00:00Z' }, { frequency: 'weekly', until: null, count: null },
    { frequency: 'weekly', count: 3 }, { frequency: 'monthly', count: 2 },
    { frequency: 'weekly', skip_dates: ['2027-01-08', '2027-01-15', '2026-12-31', 'x', 4] }, { frequency: 'weekly', count: 5, skip_dates: ['2027-01-08'] },
  ];
  const firsts = ['2026-10-31', '2026-12-04', '2026-12-31', '2027-01-08', '2027-01-09', '2027-02-05', null];
  const hours = [['20:00', '23:00'], ['22:00', '01:30'], ['22:00:00', '01:30:00'], [null, null], ['21:00', null], [null, '01:30'], ['20:00', '20:00']];
  const clocks = ['2027-01-09T00:30:00', '2027-01-09T01:30:00', '2027-01-09T12:00:00', '2027-01-16T00:10:00', '2027-02-28T12:00:00', '2027-03-14T12:00:00'].map((c) => new Date(c));

  it('whatever the rule, the first night, the hours and the clock', () => {
    let checked = 0;
    for (const recurrence_rule of rules) for (const is_recurring of [true, false]) for (const event_date of firsts) for (const [start_time, end_time] of hours) {
      const e = { event_date, start_time, end_time, is_recurring, recurrence_rule };
      for (const at of clocks) {
        // No day yet: the app keeps it in a list (''); counted, it is not to come.
        expect(inFunctions(e, wall(at)), JSON.stringify({ e, at: wall(at) })).toBe(nextNight(e, at) || null);
        checked++;
      }
      const [from, to] = ['2026-12-28', '2027-02-10'];
      expect(nightsBetween(e, from, to), JSON.stringify(e)).toEqual(event_date ? daysOf({ date: event_date, is_recurring, recurrence_rule }, from, to) : []);
    }
    expect(checked).toBeGreaterThan(9000);
  });
  it('asks the server for the same rows', () => {
    // On the band's clock a night still on is yesterday's at most; a phone can be a whole day ahead, so it asks for one more.
    expect(toComeThere(wall(new Date(2027, 0, 9, 0, 30)))).toBe(toCome(new Date(2027, 0, 10, 0, 30)));
    expect(nightIn('2026-11-23', '2026-11-29')).toBe('and(event_date.gte.2026-11-23,event_date.lte.2026-11-29),and(event_date.lte.2026-11-29,is_recurring.eq.true)');
  });
  it('the band’s clock, New York when it has none or one unknown', () => {
    const at = new Date('2027-01-09T03:30:00Z');
    expect(wallClock(at, 'Europe/Rome')).toEqual({ day: '2027-01-09', time: '04:30' });
    expect(wallClock(at, null)).toEqual({ day: '2027-01-08', time: '22:30' });
    expect(wallClock(at, 'Nowhere/Land')).toEqual({ day: '2027-01-08', time: '22:30' });
    expect(wallClock(new Date('2027-01-09T05:00:00Z'))).toEqual({ day: '2027-01-09', time: '00:00' });
  });
});

describe('gigs to come, counted', () => {
  it('one that repeats is one; called off, over or with no nights left is none', () => {
    const weekly = { event_date: '2026-10-01', is_recurring: true, recurrence_rule: { frequency: 'weekly' } };
    const rows = [
      { event_date: '2027-02-05' }, weekly, { event_date: '2027-02-05', status: 'cancelled' }, { ...weekly, status: 'Canceled' },
      { event_date: '2027-01-02' }, { ...weekly, recurrence_rule: { frequency: 'weekly', until: '2026-12-31' } }, { event_date: null },
    ];
    expect(countToCome(rows, { day: '2027-01-09', time: '12:00' })).toBe(2);
  });
  it('the quiet-band reminder and the owner’s week read by it, never by the first night', () => {
    expect(sendEmail).toMatch(/upcomingGigs[\s\S]{0,600}\.or\(toCome\(now\)\)[\s\S]{0,200}countToCome\(/);
    expect(sendEmail).not.toMatch(/\.gte\("event_date", today\)/);
    expect(ownerStats).toMatch(/is_recurring,recurrence_rule"\)\s*\.or\(nightIn\(weekStart, today\)\)/);
  });
});
