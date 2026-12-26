import { describe, expect, it } from 'vitest';
import { parseLocalDate, showsYear } from '../dates';

/** The year is said only when the day and month could be another year's. */
describe('showsYear', () => {
  const today = new Date('2026-12-25T22:00:00-05:00');
  it.each([
    ['2026-12-25', false, 'today, also late in the evening'],
    ['2027-01-10', false, 'in two weeks, next year by the calendar'],
    ['2027-11-20', false, 'within 11 months'],
    ['2027-12-20', true, 'almost a year away'],
    ['2099-12-12', true, 'far away'],
    ['2026-02-14', false, 'gone, this year'],
    ['2025-12-31', true, 'last year'],
  ])('%s: %s (%s)', (day, shown) => {
    expect(showsYear(parseLocalDate(day), today)).toBe(shown);
  });
  it('no date: no', () => expect(showsYear(new Date(NaN), today)).toBe(false));
});
