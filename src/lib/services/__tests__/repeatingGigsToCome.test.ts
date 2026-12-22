// Re-review of #736, M2: a gig that repeats is still to come while a later date
// is, though its first date (events.event_date) has passed. The two lists the
// admin confirms on left it out: deleting a sub (193), removing a member (192).
// Made-up people (New York area).
import { beforeEach, describe, expect, it, vi } from 'vitest';

let rows: unknown[] = [];
const selected: string[] = [];
vi.mock('@/lib/supabase', () => {
  const builder: Record<string, unknown> = {};
  for (const m of ['eq', 'in', 'order']) builder[m] = () => builder;
  builder.select = (cols: string) => {
    selected.push(cols);
    return builder;
  };
  builder.then = (res: (v: unknown) => unknown) => res({ data: rows, error: null });
  return { supabase: { from: () => builder } };
});

import { listDeputyLiveGigs } from '../deputies';
import { listMemberGigsToCome } from '../lineupSpots';

const weekly = { event_date: '2026-12-02', is_recurring: true };
const events = [
  { id: 'e1', title: 'Wednesday residency', ...weekly, recurrence_rule: { frequency: 'weekly', interval: 1 } },
  { id: 'e2', title: 'Ended residency', ...weekly, recurrence_rule: { frequency: 'weekly', interval: 1, until: '2026-12-16' } },
  { id: 'e3', title: 'Played once', event_date: '2026-12-02', is_recurring: false, recurrence_rule: null },
  { id: 'e4', title: 'Next month', event_date: '2027-01-15', is_recurring: false, recurrence_rule: null },
];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-21T17:00:00-05:00'), toFake: ['Date'] });
  selected.length = 0;
});

describe('a repeating gig counts by its next date', () => {
  it('193: deleting a sub lists it, on that date', async () => {
    rows = events.map((e) => ({ id: `r-${e.id}`, event_id: e.id, status: 'available', events: e }));
    const { data } = await listDeputyLiveGigs('d1');
    expect(data.map((g) => [g.title, g.date])).toEqual([['Wednesday residency', '2026-12-23'], ['Next month', '2027-01-15']]);
    expect(selected[0]).toMatch(/is_recurring/);
    expect(selected[0]).toMatch(/recurrence_rule/);
  });

  it('192: removing a member lists it, on that date', async () => {
    rows = events.map((e) => ({ event_id: e.id, role: 'Bass', status: 'confirmed', events: { ...e, status: 'confirmed', event_type: 'gig', band_id: 'b1' } }));
    const { data } = await listMemberGigsToCome('b1', 'u1');
    expect(data.map((g) => [g.title, g.date])).toEqual([['Wednesday residency', '2026-12-23'], ['Next month', '2027-01-15']]);
    expect(selected[0]).toMatch(/is_recurring/);
    expect(selected[0]).toMatch(/recurrence_rule/);
  });
});
