import { describe, expect, it } from 'vitest';
import { whoIsBusy } from './whoIsBusy';

const members = [
  { userId: 'u1', name: 'Sam' },
  { userId: 'u2', name: 'Lena' },
];
const base = { bandId: 'b1', members, date: '2026-11-28', start: '20:00', end: '23:00', busyDays: [], events: [] };

describe('who is not free on a day', () => {
  it('names who marked the day busy', () => {
    expect(whoIsBusy({ ...base, busyDays: [{ userId: 'u1', day: '2026-11-28' }], count: { free: 1, total: 2 } })).toEqual({ names: ['Sam'], others: 0 });
  });
  it('names who is on another date of this band at that time, not at another time', () => {
    const gig = { band_id: 'b1', date: '2026-11-28', time: '21:00', endTime: '23:30', status: 'CONFIRMED', bookedUserIds: ['u2'] };
    expect(whoIsBusy({ ...base, events: [gig], count: { free: 1, total: 2 } }).names).toEqual(['Lena']);
    expect(whoIsBusy({ ...base, events: [{ ...gig, time: '10:00', endTime: '11:00' }], count: { free: 1, total: 2 } })).toEqual({ names: [], others: 1 });
  });
  it('never names someone busy in another calendar: only how many', () => {
    const other = { band_id: 'b2', date: '2026-11-28', time: '21:00', endTime: '23:30', status: 'CONFIRMED', bookedUserIds: ['u2'] };
    expect(whoIsBusy({ ...base, events: [other], count: { free: 1, total: 2 } })).toEqual({ names: [], others: 1 });
  });
  it('says nothing when everybody is free, or before the count is here', () => {
    expect(whoIsBusy({ ...base, busyDays: [{ userId: 'u1', day: '2026-11-28' }], count: null })).toEqual({ names: [], others: 0 });
  });
});
