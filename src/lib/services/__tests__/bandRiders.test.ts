/** Riders & stage: a gig that repeats is on the page on its next night (final review, Dec 26). */
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('@/lib/supabase', () => {
  const from = () => {
    let rows = h.rows;
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      eq: (k: string, v: unknown) => ((rows = rows.filter((r) => k === 'band_id' || !!r[k] === v)), q),
      gte: (k: string, v: string) => ((rows = rows.filter((r) => String(r[k]) >= v)), q),
      lt: (k: string, v: string) => ((rows = rows.filter((r) => String(r[k]) < v)), q),
      limit: async () => ({ data: rows, error: null }),
    };
    return q;
  };
  return { supabase: { from }, isDemoMode: false };
});
vi.mock('../eventStage', () => ({ getEventRider: async () => ({ data: null, error: null }) }));

import { listRiderGigs } from '../bandRiders';

const gig = (id: string, event_date: string, more = {}) => ({ id, title: id, event_date, event_type: 'gig', status: 'confirmed', ...more });
const weekly = (more = {}) => ({ is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, ...more } });
const list = async (...rows: Record<string, unknown>[]) => {
  h.rows = rows;
  return (await listRiderGigs('b1', '2027-01-06')).data.map((g) => `${g.id} ${g.date}`);
};

describe('listRiderGigs', () => {
  it('a Friday residency begun weeks ago is on its next Friday, among the others by day', async () => {
    expect(await list(gig('Wedding', '2027-01-09'), gig('Fridays', '2026-12-04', weekly()), gig('Club', '2027-01-07'))).toEqual([
      'Club 2027-01-07', 'Fridays 2027-01-08', 'Wedding 2027-01-09',
    ]);
  });
  it('a series that is over, or called off, is not', async () => {
    expect(await list(gig('Over', '2026-11-06', weekly({ until: '2026-12-18' })), gig('Off', '2026-12-04', { ...weekly(), status: 'cancelled' }))).toEqual([]);
  });
  it('one that starts later keeps its first night', async () => {
    expect(await list(gig('Fridays', '2027-02-05', weekly()))).toEqual(['Fridays 2027-02-05']);
  });
});
