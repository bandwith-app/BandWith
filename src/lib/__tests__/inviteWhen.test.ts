import { describe, it, expect } from 'vitest';
import { inviteWhen } from '../inviteWhen';

// Codex delta 12-17 H12: the invite still said Friday 8 PM after the admin moved the gig to
// Saturday 9 PM; the sheet showed that copy while the offline answer was checked against the
// calendar. One version now: the live event first, then the server's row, then the copy.
describe('inviteWhen', () => {
  const stale = { event_date: '2026-12-18', event_time: '20:00' };

  it('the live calendar event wins over the notification copy', () => {
    expect(inviteWhen(stale, { date: '2026-12-19', time: '21:00', timeSet: true })).toEqual({ date: '2026-12-19', time: '21:00' });
  });

  it('a live event with no start time has none (not the calendar placeholder)', () => {
    expect(inviteWhen(stale, { date: '2026-12-19', time: '19:00', timeSet: false })).toEqual({ date: '2026-12-19', time: null });
  });

  it('not in the calendar: the row read from the server, then the copy', () => {
    expect(inviteWhen(stale, null, { date: '2026-12-19', time: '21:00:00' })).toEqual({ date: '2026-12-19', time: '21:00:00' });
    expect(inviteWhen(stale, null, null)).toEqual({ date: '2026-12-18', time: '20:00' });
  });

  it('nothing known about the time: undefined, so it is not checked', () => {
    expect(inviteWhen({ event_date: '2026-12-18' })).toEqual({ date: '2026-12-18', time: undefined });
    // An invitation refreshed by 265 for an event with no start time says so (null): checked as none.
    expect(inviteWhen({ event_date: '2026-12-18', event_time: null })).toEqual({ date: '2026-12-18', time: null });
  });
});
