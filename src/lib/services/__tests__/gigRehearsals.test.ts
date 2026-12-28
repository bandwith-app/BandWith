/**
 * "Rehearsals for this gig", now read by every member:
 * - a member's session never asks who of the subs was invited;
 * - a rehearsal that repeats is listed on its next night still on;
 * - a night moved from its series says the date it left.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const db = vi.hoisted(() => ({ asked: [] as string[], rows: [] as Record<string, unknown>[] }));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      db.asked.push(table);
      const data = table === 'events' ? db.rows : [{ event_id: 'one', deputy_name: 'Nina Alvarez', status: 'pending' }];
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'order']) q[m] = () => q;
      q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
      return q;
    },
  },
}));

import { listGigRehearsals } from '../rehearsalSubs';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-10T12:00:00'));
  db.asked.length = 0;
  db.rows = [{ id: 'one', title: 'Rehearsal', status: 'confirmed', event_date: '2027-01-20', start_time: '19:00:00' }];
});
afterEach(() => vi.useRealTimers());

describe('listGigRehearsals', () => {
  it('asks who was invited for an admin only', async () => {
    expect((await listGigRehearsals('gig', true)).data[0].subs).toEqual(['Nina Alvarez']);
    db.asked.length = 0;
    expect((await listGigRehearsals('gig', false)).data[0].subs).toEqual([]);
    expect(db.asked).toEqual(['events']);
  });

  it('a series is on its next night still on; the night moved says the date it left', async () => {
    db.rows = [
      {
        id: 'series', title: 'Weekly', status: 'confirmed', event_date: '2027-01-05', start_time: '20:00:00', is_recurring: true,
        recurrence_rule: { freq: 'weekly', interval: 1, skip_dates: ['2027-01-12'] },
      },
      { id: 'moved', title: 'Weekly', status: 'confirmed', event_date: '2027-01-14', start_time: '20:00:00', parent_event_id: 'series', moved_from: '2027-01-12' },
      { id: 'off', title: 'Extra', status: 'cancelled', event_date: '2027-01-15' },
    ];
    const { data } = await listGigRehearsals('gig', false);
    expect(data.map((r) => [r.id, r.date, r.movedFrom])).toEqual([
      ['moved', '2027-01-14', '2027-01-12'],
      ['series', '2027-01-19', undefined],
    ]);
  });
});
