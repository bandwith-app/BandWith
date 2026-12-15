import { describe, it, expect } from 'vitest';
import { RESIDENCY_MAX_NIGHTS, residencyDates, residencyDaysText, residencyErrorText, residencySummary } from '@/lib/residency';

// The same rule as bw_gig_series_dates (250); supabase/tests/gig_residency.pglite.mjs
// checks the database against the same Fri + Sat, Dec 19 → Mar 28 example.
describe('residencyDates', () => {
  it('every Fri & Sat from Dec 19 to Mar 28: 29 nights, Dec 19 to Mar 27', () => {
    const { dates, error } = residencyDates({ weekdays: [5, 6], startDate: '2026-12-19', endDate: '2027-03-28' });
    expect(error).toBeNull();
    expect(dates).toHaveLength(29);
    expect(dates[0]).toBe('2026-12-19');
    expect(dates[1]).toBe('2026-12-25');
    expect(dates[dates.length - 1]).toBe('2027-03-27');
    expect(dates.every((d) => [5, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()))).toBe(true);
  });

  it('"after N nights" makes N', () => {
    expect(residencyDates({ weekdays: [1], startDate: '2026-12-14', count: 3 }).dates).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
  });

  it('refuses more than 104 nights, either way', () => {
    expect(residencyDates({ weekdays: [5], startDate: '2026-12-18', count: RESIDENCY_MAX_NIGHTS + 1 }).error).toBe('too_many');
    expect(residencyDates({ weekdays: [0, 1, 2, 3, 4, 5, 6], startDate: '2026-12-18', endDate: '2027-06-30' }).error).toBe('too_many');
    expect(residencyDates({ weekdays: [5], startDate: '2026-12-18', count: RESIDENCY_MAX_NIGHTS }).dates).toHaveLength(104);
  });

  it('needs a day, and exactly one way to end within two years', () => {
    expect(residencyDates({ weekdays: [], startDate: '2026-12-18', count: 4 }).error).toBe('weekdays');
    expect(residencyDates({ weekdays: [5], startDate: '2026-12-18' }).error).toBe('until');
    expect(residencyDates({ weekdays: [5], startDate: '2026-12-18', endDate: '2027-01-01', count: 3 }).error).toBe('until');
    expect(residencyDates({ weekdays: [5], startDate: '2026-12-18', endDate: '2026-12-01' }).error).toBe('until');
    expect(residencyDates({ weekdays: [5], startDate: '2026-12-18', endDate: '2029-01-01' }).error).toBe('until');
    expect(residencyDates({ weekdays: [1], startDate: '2026-12-18', endDate: '2026-12-20' }).error).toBe('no_nights');
  });
});

describe('residencySummary', () => {
  it('says nights, days, period and venue in one line', () => {
    const { dates } = residencyDates({ weekdays: [5, 6], startDate: '2026-12-19', endDate: '2027-03-28' });
    expect(residencySummary(dates, [6, 5], 'Blue Note')).toBe('29 nights · every Fri & Sat · Dec 19 – Mar 27 · Blue Note');
  });

  it('lists days Monday first, with a list for three or more', () => {
    expect(residencyDaysText([0, 5])).toBe('Fri & Sun');
    expect(residencyDaysText([5, 1, 3])).toBe('Mon, Wed, and Fri');
  });

  it('one night, no venue', () => {
    expect(residencySummary(['2026-12-19'], [6], '')).toBe('1 night · every Sat · Dec 19');
  });

  it('turns the RPC codes into plain words', () => {
    expect(residencyErrorText('residency_too_many')).toMatch(/up to 104 nights/);
    expect(residencyErrorText('residency_lineup_not_member')).toMatch(/must be in the band/);
  });
});
