import { describe, it, expect, vi } from 'vitest';
import { GIG_LABELS, calendarFile, deputyFeedCalendar, gigEvent, gigIcs, gigWindow, googleCalendarUrl, type DeputyGig } from '../deputyCalendar';

const L = { loadIn: 'Load-in', soundcheck: 'Soundcheck', show: 'Show', role: 'Role' };
const gig: DeputyGig = {
  title: 'Wedding Rossi', bandName: 'Velvet Static', date: '2026-12-31', loadIn: '17:30:00', start: '21:00:00', end: '01:30:00',
  venue: 'Villa Clara', city: 'Como', address: 'Via Prova 1', role: 'Bass', url: 'https://app.bandwith.fun/deputy.html?t=abc',
};

describe('deputy calendar', () => {
  it('starts at load-in and ends after midnight on the next day', () => {
    const w = gigWindow(gig);
    if (w.allDay) throw new Error('expected times');
    // Wall-clock times held as UTC (floating; Claude review #285 r7).
    expect([w.start.getUTCDate(), w.start.getUTCHours(), w.start.getUTCMinutes()]).toEqual([31, 17, 30]);
    expect([w.end.getUTCFullYear(), w.end.getUTCMonth(), w.end.getUTCDate(), w.end.getUTCHours()]).toEqual([2027, 0, 1, 1]);
  });

  it('lasts 3 hours from the show when there is no end time, all day without times', () => {
    const w = gigWindow({ ...gig, end: null });
    if (w.allDay) throw new Error('expected times');
    expect(w.end.getUTCHours()).toBe(0);
    expect(gigWindow({ ...gig, loadIn: null, start: null, end: null }).allDay).toBe(true);
  });

  it('writes a valid .ics', () => {
    const ics = gigIcs(gig, L, 'req-1', { now: new Date(Date.UTC(2026, 10, 13, 10, 0, 0)) });
    expect(ics).toContain('DTSTART:20261231T173000');
    expect(ics).toContain('DTEND:20270101T013000');
    expect(ics).toContain('SUMMARY:Wedding Rossi · Velvet Static');
    expect(ics).toContain('LOCATION:Villa Clara\\, Via Prova 1\\, Como');
    expect(ics).toContain('DTSTAMP:20261113T100000Z');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    const allDay = gigIcs({ ...gig, loadIn: null, start: null, end: null }, L, 'req-2');
    expect(allDay).toContain('DTSTART;VALUE=DATE:20261231');
    expect(allDay).toContain('DTEND;VALUE=DATE:20270101');
  });

  it('keeps the UID and raises SEQUENCE when the gig changes; marks cancellations', () => {
    const a = gigEvent(gig, L, 'r1', { updatedAt: '2026-11-13T10:00:00Z' }).join('\n');
    const b = gigEvent(gig, L, 'r1', { updatedAt: '2026-11-14T10:00:00Z', cancelled: true }).join('\n');
    const seq = (s: string) => Number(/SEQUENCE:(\d+)/.exec(s)![1]);
    expect(a).toContain('UID:r1@bandwith');
    expect(seq(b)).toBeGreaterThan(seq(a));
    expect(a).toContain('STATUS:CONFIRMED');
    expect(b).toContain('STATUS:CANCELLED');
    const feed = calendarFile([gigEvent(gig, L, 'r1'), gigEvent({ ...gig, date: '2027-01-05' }, L, 'r2')], 'Velvet Static · BandWith');
    expect(feed.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(feed).toContain('X-WR-CALNAME:Velvet Static · BandWith');
  });

  it('writes the times as the reader does: "5 PM" in English, 24-hour in the others (walk I8)', () => {
    const times = { ...gig, loadIn: '17:00:00', soundcheck: '18:30', start: '21:00', end: '00:00' };
    const read = (lang: string) => new URL(googleCalendarUrl(times, GIG_LABELS[lang])).searchParams.get('details');
    expect(read('en')).toContain('Load-in 5 PM');
    expect(read('en')).toContain('Soundcheck 6:30 PM');
    expect(read('en')).toContain('Show 9 PM–12 AM');
    expect(read('it')).toContain('Carico 17:00');
    expect(read('it')).toContain('Show 21:00–00:00');
    expect(read('de')).toContain('Aufbau 17:00');
  });

  it('builds a Google Calendar link', () => {
    const u = new URL(googleCalendarUrl(gig, L));
    expect(u.searchParams.get('dates')).toBe('20261231T173000/20270101T013000');
    expect(u.searchParams.get('location')).toBe('Villa Clara, Via Prova 1, Como');
    expect(u.searchParams.get('details')).toContain('Load-in 17:30');
  });
});

describe('audit of #743, H1: a sub on a repeating rehearsal has every date in the feed', () => {
  const entry = {
    id: 'r1', mine: true, cancelled: false, role: 'Bass', event_title: 'Rehearsal', event_date: '2027-01-05', start_time: '19:00:00',
    end_time: '21:00:00', load_in_time: null, soundcheck_time: null, venue_name: 'Blackbox Studios', venue_city: 'Queens', venue_address: null,
    updated_at: null, recurrence: { frequency: 'weekly', interval: 1, until: '2027-03-12', skip_dates: ['2027-01-19'] },
  };

  it('repeats to its end, the skipped date out', () => {
    const ics = deputyFeedCalendar({ band_name: 'The Hudson Line', gigs: [entry] }, { token: 't', lang: 'en', one: false });
    expect(ics).toContain('DTSTART:20270105T190000');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=20270312T235959');
    expect(ics).toContain('EXDATE:20270119T190000');
  });

  it('a one-date gig has no rule', () => {
    const ics = deputyFeedCalendar({ gigs: [{ ...entry, recurrence: undefined }] }, { token: 't', lang: 'en', one: false });
    expect(ics).not.toContain('RRULE');
  });
});

// Across the March and November clock changes in New York: the times are wall
// clock times, so every date keeps 7 PM and a skipped date still matches.
describe('a sub’s weekly rehearsal across the US clock changes', () => {
  const entry = (event_date: string, until: string, skip: string) => ({
    id: 'r1', mine: true, cancelled: false, role: 'Bass', event_title: 'Rehearsal', event_date, start_time: '19:00:00', end_time: '21:00:00',
    load_in_time: null, soundcheck_time: null, venue_name: 'Blackbox Studios', venue_city: 'Queens', venue_address: null, updated_at: null,
    recurrence: { frequency: 'weekly', interval: 1, until, skip_dates: [skip] },
  });
  for (const [name, first, until, skip] of [
    ['March', '2027-03-02', '2027-03-30', '2027-03-23'],
    ['November', '2027-10-26', '2027-11-23', '2027-11-16'],
  ]) {
    it(`${name}: same local time, and the skipped date is left out`, () => {
      vi.stubEnv('TZ', 'America/New_York');
      try {
        const ics = deputyFeedCalendar({ band_name: 'The Hudson Line', gigs: [entry(first, until, skip)] }, { token: 't', lang: 'en', one: false });
        const d = (s: string) => s.replace(/-/g, '');
        expect(ics).toContain(`DTSTART:${d(first)}T190000\r\n`);
        expect(ics).toContain(`DTEND:${d(first)}T210000\r\n`);
        expect(ics).toContain(`UNTIL=${d(until)}T235959\r\n`);
        expect(ics).toContain(`EXDATE:${d(skip)}T190000\r\n`);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  }
});
