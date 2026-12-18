import { describe, it, expect } from 'vitest';
import { answeredDate, eventStartTime, inviteWhen, isResidencyInvite, seriesSeen } from '../inviteWhen';

// Codex delta 12-17 H12: the invite still said Friday 8 PM after the admin moved the gig to
// Saturday 9 PM; the sheet showed that copy while the offline answer was checked against the
// calendar. One version now: the live event first, then the server's row; the copy only to show
// (Codex rev2 of #703 #1: never answered for, the server could not check it).
describe('inviteWhen', () => {
  const stale = { event_date: '2026-12-18', event_time: '20:00' };

  it('the live calendar event wins over the notification copy', () => {
    expect(inviteWhen(stale, { date: '2026-12-19', time: '21:00', timeSet: true })).toEqual({ date: '2026-12-19', time: '21:00', source: 'event', series: { repeats: false } });
  });

  it('a live event with no start time has none (not the calendar placeholder)', () => {
    expect(inviteWhen(stale, { date: '2026-12-19', time: '19:00', timeSet: false })).toEqual({ date: '2026-12-19', time: null, source: 'event', series: { repeats: false } });
  });

  it('not in the calendar: the row read from the server (none set: null)', () => {
    expect(inviteWhen(stale, null, { date: '2026-12-19', time: '21:00:00' })).toEqual({ date: '2026-12-19', time: '21:00:00', source: 'event', series: { repeats: false } });
    expect(inviteWhen(stale, null, { date: '2026-12-19', time: null })).toEqual({ date: '2026-12-19', time: null, source: 'event', series: { repeats: false } });
  });

  it('rev2 #1: only the copy, or nothing: shown, never answered for', () => {
    expect(inviteWhen(stale, null, null)).toEqual({ date: '2026-12-18', time: '20:00', source: 'notification' });
    expect(inviteWhen({ event_date: '2026-12-18' })).toEqual({ date: '2026-12-18', time: undefined, source: 'notification' });
    // A residency newcomer's invitation has no date at all (250).
    expect(inviteWhen({ residency: true })).toEqual({ time: undefined, source: 'none' });
  });

  // rev2 #2: a weekly rehearsal from Dec 2, invited (or refreshed by 265) for Dec 23.
  describe('a repeating rehearsal', () => {
    const series = { date: '2026-12-02', time: '19:00', timeSet: true, is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    it('the invitation\'s date, when it is still one of its dates', () => {
      expect(inviteWhen({ event_date: '2026-12-23' }, series, null, '2026-12-17').date).toBe('2026-12-23');
      expect(inviteWhen({ event_date: '2026-12-23' }, null, series, '2026-12-17').date).toBe('2026-12-23');
    });
    it('else its next date from today, never the first one long past', () => {
      expect(inviteWhen({ event_date: '2026-12-24' }, series, null, '2026-12-17').date).toBe('2026-12-23');
      expect(inviteWhen({}, series, null, '2026-12-17').date).toBe('2026-12-23');
      const skipped = { ...series, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-23'] } };
      expect(inviteWhen({ event_date: '2026-12-23' }, skipped, null, '2026-12-17').date).toBe('2026-12-30');
    });
  });
});

// rev2 #12: rows from before start_time keep their time in "time" (the server reads both).
describe('eventStartTime', () => {
  it('start_time, else the legacy time, else none', () => {
    expect(eventStartTime({ start_time: '21:00:00', time: '20:00' })).toBe('21:00:00');
    expect(eventStartTime({ start_time: null, time: '20:00' })).toBe('20:00');
    expect(eventStartTime({})).toBeNull();
  });
});

// rev2 #11: a no from the sheet told the admins the invitation's old date.
describe('answeredDate', () => {
  it('the date the sheet showed, else the copy', () => {
    expect(answeredDate({ date: '2026-12-19', time: '21:00', source: 'event' }, { event_date: '2026-12-18' })).toBe('2026-12-19');
    expect(answeredDate(undefined, { event_date: '2026-12-18' })).toBe('2026-12-18');
    expect(answeredDate(undefined, null)).toBeUndefined();
  });
});

// Codex rev3 of #703 #3: the series is answered as seen; 265 compares it with the event now.
describe('seriesSeen', () => {
  const rule = { frequency: 'weekly', interval: 1 };
  it('a repeating event: its first date and rule (an opened date: its series start)', () => {
    expect(seriesSeen({ date: '2026-12-23', seriesDate: '2026-12-02', is_recurring: true, recurrence_rule: rule })).toEqual({ repeats: true, anchor: '2026-12-02', rule });
    expect(seriesSeen({ date: '2026-12-02', is_recurring: true, recurrence_rule: rule })).toEqual({ repeats: true, anchor: '2026-12-02', rule });
  });
  it('one date (or a rule 265 does not read as one): repeats false; nothing known: undefined', () => {
    expect(seriesSeen({ date: '2026-12-02' })).toEqual({ repeats: false });
    expect(seriesSeen({ date: '2026-12-02', is_recurring: true, recurrence_rule: null })).toEqual({ repeats: false });
    expect(seriesSeen(null)).toBeUndefined();
  });
  it('inviteWhen carries it', () => {
    expect(inviteWhen({ event_date: '2026-12-23' }, { date: '2026-12-02', time: '19:00', timeSet: true, is_recurring: true, recurrence_rule: rule }, null, '2026-12-17').series)
      .toEqual({ repeats: true, anchor: '2026-12-02', rule });
  });
});

// rev3 #1 (H11): a residency's invitation is one answer for all its nights (250): never kept on a
// phone as one night's answer.
describe('isResidencyInvite', () => {
  it('residency or several nights: yes; a gig invitation: no', () => {
    expect(isResidencyInvite({ residency: true, series_id: 's1', event_ids: ['a', 'b'] })).toBe(true);
    expect(isResidencyInvite({ event_ids: ['a'] })).toBe(true);
    expect(isResidencyInvite({ event_id: 'e1', event_date: '2026-12-19' })).toBe(false);
    expect(isResidencyInvite(null)).toBe(false);
  });
});
