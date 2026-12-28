/**
 * Dec 20 feedback, block 4 (E4), cases 85 and 89: the rules the Home and
 * Calendar lists share (lib/upcomingList), and AuthenticatedApp's two
 * builders using them (they live inside the component, so their use is
 * checked on the source, as AuthenticatedApp.occurrenceIds.test does).
 */
import { describe, it, expect } from 'vitest';
import appSrc from '@/app/AuthenticatedApp.tsx?raw';
import homeSrc from '@/app/views/HomeView.tsx?raw';
import { stillOn, eventKey, endsAfterMidnightNow } from '../upcomingList';

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);

describe('85: stillOn, until the event ends', () => {
  const show = { event_date: '2099-03-01', start_time: '22:00', end_time: '01:30' };
  it('today and later are on', () => {
    expect(stillOn({ event_date: '2099-03-02' }, at(2099, 3, 2, 23, 59))).toBe(true);
    expect(stillOn({ date: '2099-03-05' }, at(2099, 3, 2, 9))).toBe(true);
  });
  it('a show past midnight is on until its end time', () => {
    expect(stillOn(show, at(2099, 3, 2, 0, 10))).toBe(true);
    expect(stillOn(show, at(2099, 3, 2, 1, 29))).toBe(true);
    expect(stillOn(show, at(2099, 3, 2, 1, 30))).toBe(true); // late, below
  });
  it('the app shape (date, time, endTime) too', () => {
    expect(stillOn({ date: '2099-03-01', time: '22:00', endTime: '02:00' }, at(2099, 3, 2, 1))).toBe(true);
  });
  // Walk 7, F1: as long as the page keeps Live (runsLate), the lists keep the gig.
  it('past its end it stays three hours; with no end, until 6 the next morning', () => {
    const early = { event_date: '2099-03-01', start_time: '20:00', end_time: '23:00' };
    expect(stillOn(early, at(2099, 3, 2, 1, 59))).toBe(true);
    expect(stillOn(early, at(2099, 3, 2, 2, 0))).toBe(false);
    expect(stillOn(show, at(2099, 3, 2, 4, 29))).toBe(true);
    expect(stillOn(show, at(2099, 3, 2, 4, 30))).toBe(false);
    expect(stillOn({ event_date: '2099-03-01', start_time: '22:00' }, at(2099, 3, 2, 5, 59))).toBe(true);
    expect(stillOn({ event_date: '2099-03-01', start_time: '22:00' }, at(2099, 3, 2, 6, 0))).toBe(false);
    expect(endsAfterMidnightNow(early, at(2099, 3, 2, 0, 50))).toBe(true);
  });
  it('two days ago is over whatever its times', () => {
    expect(stillOn({ event_date: '2099-02-28', start_time: '22:00', end_time: '01:30' }, at(2099, 3, 2, 6, 10))).toBe(false);
  });
  it('endsAfterMidnightNow: only the show from the day before that is still on', () => {
    expect(endsAfterMidnightNow(show, at(2099, 3, 2, 0, 10))).toBe(true);
    expect(endsAfterMidnightNow({ event_date: '2099-03-02', start_time: '22:00', end_time: '01:30' }, at(2099, 3, 2, 0, 10))).toBe(false);
  });
});

describe('89: eventKey, one row per event, never per title', () => {
  it('two events with the same title, day and time differ', () => {
    const a = { id: 'g-a', title: 'Wedding', event_date: '2099-03-05', start_time: '20:30' };
    const b = { ...a, id: 'g-b' };
    expect(eventKey(a)).not.toBe(eventKey(b));
  });
  it('a repeating event: its date read as a row and as an expanded date are the same', () => {
    const row = { id: 'r1', event_date: '2099-03-10' };
    const expanded = { id: 'r1-occ-2099-03-10', eventId: 'r1', occurrence_of: 'r1', date: '2099-03-10' };
    const item = { id: 4242, eventId: 'r1', date: '2099-03-10' };
    expect(eventKey(expanded)).toBe(eventKey(row));
    expect(eventKey(item)).toBe(eventKey(row));
    expect(eventKey({ ...expanded, date: '2099-03-17' })).not.toBe(eventKey(row));
  });
});

describe('the Home and Calendar builders use them', () => {
  it('no list is deduplicated by title, day and time any more', () => {
    expect(appSrc).not.toMatch(/\$\{normTitle\}::\$\{normDate\}::\$\{normTime\}/);
    expect(homeSrc).not.toMatch(/\$\{normTitle\}::\$\{normDate\}::\$\{normTime\}/);
  });
  it('the dashboard list keeps an event until it ends', () => {
    expect(appSrc).toMatch(/stillOn\(/);
    expect(homeSrc).toMatch(/stillOn\(/);
  });
});
