import { describe, it, expect } from 'vitest';
import { memberNext } from '../memberNext';

const ev = (id: string, date: string, extra: Record<string, unknown> = {}) => ({
  id, band_id: 'b1', title: ` ${id} `, event_type: 'gig', status: 'confirmed', event_date: date, start_time: '20:30:00', ...extra,
});

describe('memberNext', () => {
  const today = '2026-12-10';
  const events = [
    ev('wedding', '2026-12-12'),
    ev('rehearsal', '2026-12-11', { event_type: 'rehearsal', start_time: '21:00' }),
    ev('past', '2026-12-01'),
    ev('cancelled', '2026-12-13', { status: 'cancelled' }),
    ev('other-band', '2026-12-14', { band_id: 'b2' }),
    ev('declined', '2026-12-15'),
    ev('quote', '2026-12-18', { status: 'tentative' }),
    ev('later', '2027-01-20'),
  ];
  const rows = [
    { event_id: 'wedding', status: 'confirmed', role: 'Vocals' },
    { event_id: 'rehearsal', status: 'confirmed', role: 'member' },
    { event_id: 'past', status: 'confirmed' },
    { event_id: 'cancelled', status: 'confirmed' },
    { event_id: 'other-band', status: 'confirmed' },
    { event_id: 'declined', status: 'declined' },
    { event_id: 'quote', status: 'pending' },
    { event_id: 'later', status: 'confirmed' },
  ];

  it('lists the next three in this band the member has not declined, soonest first', () => {
    const r = memberNext(rows, events, { bandId: 'b1', today });
    expect(r.map((x) => x.eventId)).toEqual(['rehearsal', 'wedding', 'quote']);
    expect(r[0]).toMatchObject({ title: 'rehearsal', eventType: 'rehearsal', start: '21:00', part: null, answer: 'in' });
    expect(r[1]).toMatchObject({ part: 'Vocals', start: '20:30' });
    expect(r[2]).toMatchObject({ answer: 'pending', eventStatus: 'tentative' });
  });

  it('a weekly rehearsal begun in November is on its next day', () => {
    const weekly = ev('weekly', '2026-11-03', { event_type: 'rehearsal', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
    const r = memberNext([{ event_id: 'weekly', status: 'confirmed' }, ...rows], [weekly, ...events], { bandId: 'b1', today });
    expect(r.map((x) => `${x.eventId} ${x.day}`)).toEqual(['rehearsal 2026-12-11', 'wedding 2026-12-12', 'weekly 2026-12-15']);
  });

  it('a night they can\'t make is passed over: the next one they can (355)', () => {
    const weekly = ev('weekly', '2026-11-03', { event_type: 'rehearsal', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
    const day = (cantNights: string[], rule = {}) => memberNext([{ event_id: 'weekly', status: 'confirmed', cantNights }], [{ ...weekly, recurrence_rule: { frequency: 'weekly', interval: 1, ...rule } }], { bandId: 'b1', today }).map((x) => x.day);
    expect(day(['2026-12-15'])).toEqual(['2026-12-22']);
    expect(day(['2026-12-22'])).toEqual(['2026-12-15']);
    // None left they can make.
    expect(day(['2026-12-15'], { until: '2026-12-15' })).toEqual([]);
  });

  it('skips events the member is not on, and honours the limit', () => {
    expect(memberNext([], events, { bandId: 'b1', today })).toEqual([]);
    expect(memberNext(rows, events, { bandId: 'b1', today, limit: 5 })).toHaveLength(4);
  });
});
