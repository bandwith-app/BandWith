import { describe, expect, it } from 'vitest';
import { betterDay, nextFreeDay, proposeRehearsal, takenBy, weekOf } from '@/lib/nextRehearsal';
import { toDatePickerEvents } from '@/app/components/ui/DatePicker';

// Monday Nov 16, 2026.
const TODAY = '2026-11-16';
const weekly = {
  eventId: 'w', band_id: 'b1', title: 'Weekly rehearsal', status: 'REHEARSAL', eventType: 'rehearsal', date: '2026-10-06', time: '19:00', endTime: '22:00',
  venueName: 'Blackbox Studios', venueAddress: '48 Ingraham St', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 },
};
const gig = (date: string, title = 'Rooftop party', extra = {}) => ({ eventId: `g-${date}`, band_id: 'b1', title, status: 'CONFIRMED', eventType: 'gig', date, time: '20:00', endTime: '23:00', venueName: 'Pier 9', ...extra });

describe('the rehearsal New rehearsal proposes', () => {
  it('a repeating rehearsal fills its later dates in the date picker too', () => {
    const days = toDatePickerEvents([{ ...weekly, date: '2026-10-06' }], undefined, TODAY).map((e) => e.date);
    expect(days).toContain('2026-11-17');
    expect(days).toContain('2026-11-24');
    expect(toDatePickerEvents([{ ...weekly, recurrence_rule: { ...weekly.recurrence_rule, skip_dates: ['2026-11-17'] } }], undefined, TODAY).map((e) => e.date)).not.toContain('2026-11-17');
  });

  it('is on the first day with nothing on it, at the band’s usual time and place, and says what it stepped over', () => {
    const p = proposeRehearsal({ events: [weekly, gig('2026-11-18')], bandId: 'b1', today: TODAY });
    expect(p).toMatchObject({ date: '2026-11-19', start: '19:00', end: '22:00', place: { name: 'Blackbox Studios', address: '48 Ingraham St' } });
    expect(p.over).toMatchObject({ day: '2026-11-17', event: { title: 'Weekly rehearsal' } });
  });

  it('tomorrow when tomorrow is free, with nothing to explain', () => {
    const p = proposeRehearsal({ events: [gig('2026-11-20')], bandId: 'b1', today: TODAY });
    expect(p).toMatchObject({ date: '2026-11-17', start: '20:00', end: '22:00', place: null, over: null });
  });

  it('a cancelled gig frees its day; my own dates and another band’s fill theirs', () => {
    const p = proposeRehearsal({
      events: [gig('2026-11-17', 'Off', { cancelled: true }), gig('2026-11-18', 'Dentist', { band_id: undefined }), gig('2026-11-19', 'Night Owls', { band_id: 'b2' })],
      bandId: 'b1', today: TODAY,
    });
    expect(p.date).toBe('2026-11-17');
    const q = proposeRehearsal({ events: [gig('2026-11-17', 'Dentist', { band_id: undefined }), gig('2026-11-18', 'Night Owls', { band_id: 'b2' })], bandId: 'b1', today: TODAY });
    expect(q.date).toBe('2026-11-19');
  });

  it('usual means the most common of the last ones, and never another band’s', () => {
    const r = (date: string, time: string, endTime: string, venueName: string, band_id = 'b1') => ({ eventId: date + band_id, band_id, title: 'R', status: 'REHEARSAL', eventType: 'rehearsal', date, time, endTime, venueName });
    const p = proposeRehearsal({
      events: [r('2026-11-02', '19:00', '22:00', 'Blackbox Studios'), r('2026-11-09', '19:00', '22:00', 'Blackbox Studios'), r('2026-11-12', '15:00', '17:00', 'Marta’s place'), r('2026-11-14', '10:00', '12:00', 'Dock 5', 'b2')],
      bandId: 'b1', today: TODAY,
    });
    expect(p).toMatchObject({ start: '19:00', end: '22:00', place: { name: 'Blackbox Studios' } });
  });

  it('a day asked for is kept, taken or not', () => {
    expect(proposeRehearsal({ events: [weekly], bandId: 'b1', today: TODAY, day: '2026-11-17' })).toMatchObject({ date: '2026-11-17', over: null });
  });

  it('for a gig: before it, never on it or after', () => {
    expect(proposeRehearsal({ events: [weekly, gig('2026-11-21')], bandId: 'b1', today: TODAY, before: '2026-11-21' }).date).toBe('2026-11-18');
    // Every day before it is taken: the day before.
    expect(proposeRehearsal({ events: [weekly, gig('2026-11-18')], bandId: 'b1', today: TODAY, before: '2026-11-18' }).date).toBe('2026-11-17');
    // The gig is tomorrow: today.
    expect(proposeRehearsal({ events: [gig('2026-11-17')], bandId: 'b1', today: TODAY, before: '2026-11-17' }).date).toBe(TODAY);
    // A gig already played: as if there were none.
    expect(proposeRehearsal({ events: [], bandId: 'b1', today: TODAY, before: '2026-11-01' }).date).toBe('2026-11-17');
  });

  it('what is on a day, and the next one free after it', () => {
    expect(takenBy([weekly], '2026-11-24')).toMatchObject({ title: 'Weekly rehearsal' });
    expect(takenBy([weekly], '2026-11-25')).toBeNull();
    expect(nextFreeDay([weekly, gig('2026-11-25')], '2026-11-24')).toBe('2026-11-26');
    expect(nextFreeDay([weekly], '2026-11-24', '2026-11-25')).toBeNull();
  });

  it('fewer than half free: the day of the same week most of them can, with nothing on it', () => {
    const free = (counts: Record<string, number>) => new Map(Object.entries(counts).map(([d, n]) => [d, { free: n, total: 5 }]));
    const ask = (counts: Record<string, number>, extra = {}) => betterDay({ date: '2026-11-18', today: TODAY, free: free(counts), events: [weekly], ...extra });
    // Tuesday has the weekly rehearsal; Thursday and Friday are as good: the nearest.
    expect(ask({ '2026-11-17': 5, '2026-11-18': 2, '2026-11-19': 4, '2026-11-20': 4 })).toEqual({ day: '2026-11-19', free: 4, total: 5 });
    expect(ask({ '2026-11-18': 2, '2026-11-19': 3, '2026-11-20': 4 })?.day).toBe('2026-11-20');
    // Half or more can come, no day is better, another week, before today, the gig's own day: nothing to say.
    expect(ask({ '2026-11-18': 3, '2026-11-20': 5 })).toBeNull();
    expect(ask({ '2026-11-18': 2, '2026-11-20': 2 })).toBeNull();
    expect(ask({ '2026-11-18': 2, '2026-11-23': 5 })).toBeNull();
    expect(ask({ '2026-11-16': 5, '2026-11-18': 2 }, { today: '2026-11-18' })).toBeNull();
    expect(ask({ '2026-11-18': 2, '2026-11-20': 5 }, { before: '2026-11-20' })).toBeNull();
    expect(weekOf('2026-11-22')).toEqual(['2026-11-16', '2026-11-22']);
  });
});
