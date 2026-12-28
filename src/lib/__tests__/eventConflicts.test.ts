import { describe, it, expect } from 'vitest';
import { findCalendarEvent, findEventConflicts } from '../eventConflicts';

const calendar = [
  { id: 101, eventId: 'uuid-invited', title: 'Invited gig', date: '2026-12-05', status: 'TENTATIVE' },
  { id: 102, eventId: 'uuid-other', title: 'Wedding', date: '2026-12-05', time: '18:00', status: 'CONFIRMED' },
  { id: 103, eventId: 'uuid-cancelled', title: 'Old', date: '2026-12-05', status: 'cancelled' },
  { id: 104, eventId: 'uuid-next-day', title: 'Club', date: '2026-12-06', status: 'CONFIRMED' },
];

describe('eventConflicts', () => {
  it('finds the invited event by UUID even when id is numeric', () => {
    expect(findCalendarEvent(calendar, 'uuid-invited')?.id).toBe(101);
    expect(findCalendarEvent(calendar, 'missing')).toBeNull();
  });

  it('returns other active events on the same date only', () => {
    const conflicts = findEventConflicts(calendar, { eventId: 'uuid-invited', date: '2026-12-05' });
    expect(conflicts.map((c) => c.eventId)).toEqual(['uuid-other']);
  });

  it('returns nothing without a date or calendar', () => {
    expect(findEventConflicts(calendar, { eventId: 'uuid-invited', date: null })).toEqual([]);
    expect(findEventConflicts(undefined, { eventId: 'x', date: '2026-12-05' })).toEqual([]);
  });

  it('a repeating rehearsal is on that day too, with that day, unless that date was deleted (walk C4)', () => {
    const weekly = { id: 9, eventId: 'weekly', title: 'Weekly rehearsal', date: '2026-12-01', status: 'REHEARSAL', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-15'] } };
    expect(findEventConflicts([weekly], { eventId: 'x', date: '2026-12-08' })).toEqual([expect.objectContaining({ eventId: 'weekly', date: '2026-12-08' })]);
    expect(findEventConflicts([weekly], { eventId: 'x', date: '2026-12-15' })).toEqual([]);
    expect(findEventConflicts([weekly], { eventId: 'x', date: '2026-12-09' })).toEqual([]);
  });

  it('a date I said no to is not on my day', () => {
    expect(findEventConflicts([{ ...calendar[1], myAnswer: 'out' }], { eventId: 'x', date: '2026-12-05' })).toEqual([]);
  });
});
