import { describe, it, expect } from 'vitest';
import { movedSinceNotice } from '@/lib/inviteWhen';

/** Review of #734, H1: is the event's day or time still the one the notice was sent with? */
describe('movedSinceNotice', () => {
  const data = { event_date: '2027-01-15', event_time: '21:00' };
  const at = { source: 'event' as const, date: '2027-01-15', time: '21:00:00' };
  it('the same day and time, however written', () => expect(movedSinceNotice(data, at)).toBe(false));
  it('another day or time', () => {
    expect(movedSinceNotice(data, { ...at, date: '2027-01-16' })).toBe(true);
    expect(movedSinceNotice(data, { ...at, time: '18:00' })).toBe(true);
    expect(movedSinceNotice(data, { ...at, time: null })).toBe(true);
    expect(movedSinceNotice({ ...data, event_time: null }, at)).toBe(true);
  });
  it('a notice with no day showed none', () => expect(movedSinceNotice({}, at)).toBe(true));
  it('a notice that never carried a time: the day only', () => expect(movedSinceNotice({ event_date: '2027-01-15' }, at)).toBe(false));
  it('the event not read: nothing to compare (the answer goes through the sheet anyway)', () =>
    expect(movedSinceNotice(data, { source: 'notification', date: '2027-01-15' })).toBe(false));
});
