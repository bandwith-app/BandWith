import { describe, it, expect } from 'vitest';
import {
  RESIDENCY_MAX_NIGHTS,
  bandToday,
  collapseResidencyNights,
  residencyDates,
  residencyDaysText,
  residencyEndsSoon,
  residencyErrorText,
  residencyExtensionDates,
  residencyMonths,
  residencyNightHasProblem,
  residencyNightState,
  residencySummary,
} from '@/lib/residency';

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


describe('residency nights', () => {
  it('a night is complete when everyone answered yes or out with a deputy', () => {
    const s = residencyNightState({ id: 'n', date: '2027-01-08', lineup: [{ userId: 'a', status: 'confirmed' }, { userId: 'b', status: 'declined' }], deputiesFor: ['b'], setlistId: 'sl' });
    expect(s).toMatchObject({ complete: true, missing: 0, setlistReady: true, cancelled: false });
    const t = residencyNightState({ id: 'n', date: '2027-01-08', lineup: [{ userId: 'a', status: 'pending' }, { userId: 'b', status: 'declined' }] });
    expect(t).toMatchObject({ complete: false, missing: 1, waiting: 1 });
    expect(residencyNightHasProblem(t)).toBe(true);
    expect(residencyNightHasProblem(residencyNightState({ id: 'n', date: 'x', status: 'cancelled', lineup: [] }))).toBe(true);
  });

  it('months: totals and paid count over nights not cancelled', () => {
    const months = residencyMonths([
      { date: '2027-01-15', fee: 1200, paid: true },
      { date: '2026-12-19', fee: 1200, paid: true },
      { date: '2027-01-08', fee: 1000, paid: false },
      { date: '2027-01-22', fee: 1200, paid: false, status: 'cancelled' },
    ]);
    expect(months.map((m) => [m.month, m.count, m.total, m.paidCount])).toEqual([
      ['2026-12', 1, 1200, 1],
      ['2027-01', 2, 2200, 1],
    ]);
  });

  it('lists keep only the next night of each residency, plus problem nights and the past', () => {
    const items = [
      { id: 'past', s: 'r', d: '2026-12-12' },
      { id: 'n1', s: 'r', d: '2026-12-19' },
      { id: 'n2', s: 'r', d: '2026-12-25' },
      { id: 'n3', s: 'r', d: '2026-12-26', problem: true },
      { id: 'n4', s: 'r', d: '2027-01-01' },
      { id: 'gig', s: null, d: '2026-12-20' },
    ];
    const out = collapseResidencyNights(items, { seriesOf: (x) => x.s, dateOf: (x) => x.d, today: '2026-12-15', problem: (x) => !!x.problem });
    expect(out.map((x) => x.id)).toEqual(['past', 'n1', 'n3', 'gig']);
  });

  it('ends soon: from 14 days before the last night', () => {
    expect(residencyEndsSoon('2027-03-13', '2027-03-27')).toBe(true);
    expect(residencyEndsSoon('2027-03-12', '2027-03-27')).toBe(false);
    expect(residencyEndsSoon('2027-03-28', '2027-03-27')).toBe(false);
    expect(residencyEndsSoon('2027-03-20', '2027-03-27', 'ended')).toBe(false);
  });

  it('an extension continues the pattern after the last night', () => {
    const { dates } = residencyExtensionDates([5, 6], '2027-03-27', '2027-03-15', { count: 4 });
    expect(dates).toEqual(['2027-04-02', '2027-04-03', '2027-04-09', '2027-04-10']);
  });
});

// Codex round 4 (#701): the residency page counts from the band's today (263's
// bw_series_band_today), not the phone's: an admin abroad is a day ahead.
describe('bandToday', () => {
  const at = new Date('2026-12-18T02:00:00Z'); // Dec 17, 9 PM in New York
  it("is the date in the band's zone", () => {
    expect(bandToday('America/New_York', at)).toBe('2026-12-17');
    expect(bandToday('Europe/Rome', at)).toBe('2026-12-18');
  });
  it('is New York when the zone is missing or not a zone (as 216)', () => {
    expect(bandToday(null, at)).toBe('2026-12-17');
    expect(bandToday('Mars/Base', at)).toBe('2026-12-17');
  });
});
