import { describe, it, expect } from 'vitest';
import { yourTurn } from '../yourTurn';

/**
 * Owner request Dec 15: two weeks before a series ends, admins get a card
 * on Home ("This series ends … · Extend"). Members don't; a series with no
 * end, or one ending later, makes none.
 */
const series = (rule: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
  id: 's1',
  eventId: 's1',
  title: 'Weekly run-through',
  event_type: 'rehearsal',
  status: 'rehearsal',
  event_date: '2026-12-01',
  is_recurring: true,
  recurrence_rule: { frequency: 'weekly', interval: 1, ...rule },
  ...over,
});

const ends = (input: Parameters<typeof yourTurn>[0]) => yourTurn(input).filter((i) => i.kind === 'seriesEnds');

describe('Your turn: a series about to end', () => {
  it('admins: one card with the last date, even with its dates in the list too', () => {
    const base = series({ until: '2026-12-29' });
    const occ = { ...base, id: 's1-occ-2026-12-22', occurrence_of: 's1', event_date: '2026-12-22' };
    expect(ends({ today: '2026-12-16', isAdmin: true, events: [occ, base] })).toEqual([
      expect.objectContaining({ eventId: 's1', title: 'Weekly run-through', lastDate: '2026-12-29' }),
    ]);
  });

  it('members get none', () => {
    expect(ends({ today: '2026-12-16', isAdmin: false, events: [series({ until: '2026-12-29' })] })).toEqual([]);
  });

  it('no end, or an end more than two weeks away: none', () => {
    expect(ends({ today: '2026-12-16', isAdmin: true, events: [series({})] })).toEqual([]);
    expect(ends({ today: '2026-12-16', isAdmin: true, events: [series({ until: '2027-01-12' })] })).toEqual([]);
  });

  it('a series already over: none', () => {
    expect(ends({ today: '2026-12-16', isAdmin: true, events: [series({ until: '2026-12-08' })] })).toEqual([]);
  });
});
