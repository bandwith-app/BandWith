/** A sub gig already played still read "Booked" and could be answered (walk 12-30, C1). */
import { describe, it, expect } from 'vitest';
import { subOver } from '../subOver';

const gig = (over: object = {}) => ({ event_date: '2027-03-12', start_time: '19:00', end_time: '23:00', ...over });
const at = (day: number, h: number, m = 0) => new Date(2027, 2, day, h, m);

describe('over, for a sub', () => {
  it('not on its day, over the day after', () => {
    expect(subOver(gig(), at(12, 23, 30))).toBe(false);
    expect(subOver(gig(), at(13, 9))).toBe(true);
  });

  it('a night past midnight is still on', () => {
    expect(subOver(gig({ start_time: '22:00', end_time: '01:30' }), at(13, 0, 40))).toBe(false);
    expect(subOver(gig({ start_time: '22:00', end_time: '01:30' }), at(13, 12))).toBe(true);
  });

  it('a repeating rehearsal ends with its last day; no date is never over', () => {
    expect(subOver(gig({ repeats: { until: '2027-04-30' } }), at(20, 12))).toBe(false);
    expect(subOver(gig({ repeats: { until: null } }), at(20, 12))).toBe(false);
    expect(subOver(gig({ repeats: { until: '2027-03-12' } }), at(20, 12))).toBe(true);
    expect(subOver(gig({ event_date: null }), at(20, 12))).toBe(false);
  });
});
