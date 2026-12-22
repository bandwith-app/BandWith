// Review of #736 (block 5 H2, case 192): before Remove, the admin sees every
// gig to come that still counts the member. M1: the server (292) frees every
// answer but "declined" (accepted, tentative, invited, available too), so the
// list shows the same gigs. L2: the read keeps the band filter on the server.
// Made-up band and people (New York area).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let rows: unknown[] = [];
vi.mock('@/lib/supabase', () => {
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'gte', 'lte', 'or', 'order']) {
    builder[m] = (...a: unknown[]) => {
      calls.push([m, a]);
      return builder;
    };
  }
  builder.then = (res: (v: unknown) => unknown) => res({ data: rows, error: null });
  return { supabase: { from: (t: string) => { calls.push(['from', [t]]); return builder; } } };
});

import { listMemberGigsToCome } from '../lineupSpots';

const gig = (id: string, title: string, status: string, over: Record<string, unknown> = {}) => ({
  event_id: id,
  role: 'Bass',
  status,
  events: { id, title, event_date: '2099-01-15', status: 'confirmed', event_type: 'gig', band_id: 'b1', ...over },
});

beforeEach(() => {
  calls.length = 0;
  rows = [];
});

describe('192 / M1: the gigs that lose the member', () => {
  it('lists every answer the server frees: all but "declined"', async () => {
    rows = [
      gig('e1', 'Club night', 'accepted'),
      gig('e2', 'Rooftop Session', 'tentative'),
      gig('e3', 'Harbor Gala', 'invited'),
      gig('e4', 'Pier party', 'available'),
      gig('e5', 'Block party', 'confirmed'),
      gig('e6', 'Summer Fest', 'declined'),
    ];
    const { data, error } = await listMemberGigsToCome('b1', 'u-jonah');
    expect(error).toBeNull();
    expect(data.map((g) => g.title).sort()).toEqual(['Block party', 'Club night', 'Harbor Gala', 'Pier party', 'Rooftop Session']);
  });

  it('a gig played, cancelled or a rehearsal is not listed', async () => {
    rows = [
      gig('e1', 'Club night', 'confirmed', { event_date: '2001-01-15' }),
      gig('e2', 'Rooftop Session', 'confirmed', { status: 'cancelled' }),
      gig('e3', 'Weekly rehearsal', 'confirmed', { event_type: 'rehearsal' }),
    ];
    expect((await listMemberGigsToCome('b1', 'u-jonah')).data).toEqual([]);
  });

  it('L2: the band is filtered on the server (another band’s gigs are never read)', async () => {
    await listMemberGigsToCome('b1', 'u-jonah');
    expect(calls).toContainEqual(['eq', ['events.band_id', 'b1']]);
    expect(calls).toContainEqual(['eq', ['user_id', 'u-jonah']]);
  });
});
