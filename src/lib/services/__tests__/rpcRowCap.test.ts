/**
 * Review of PR #730 (H1, M2): the server answers an RPC that returns a table
 * with at most 1,000 rows, and says nothing about the rest. Reading every
 * event (case 88) made it reachable: the oldest gigs lost their client and
 * price, and the later lineup rows lost their fee. The ids are now read in
 * chunks, so every row comes back.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const MAX_ROWS = 1000;
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a), from: vi.fn(), auth: { getSession: async () => ({ data: { session: null } }) } },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

import { getEventPrivate } from '../eventPrivate';
import { getEventMemberMoney } from '../eventMemberMoney';
import { readAllPages } from '../allPages';

const eventIds = Array.from({ length: 1200 }, (_, i) => `e${String(i).padStart(4, '0')}`);

beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation(async (fn: string, args: { p_event_ids?: string[] }) => {
    const ids = args.p_event_ids ?? [];
    const rows =
      fn === 'bw_event_private'
        ? ids.map((id) => ({ event_id: id, private: { client_name: `Client of ${id}`, fee: 500 } }))
        : ids.flatMap((id) => ['u1', 'u2', 'u3'].map((u) => ({ event_id: id, user_id: u, fee: 100, paid_at: null })));
    // PostgREST max-rows: the answer is cut at 1,000 rows, with no error.
    return { data: rows.slice(0, MAX_ROWS), error: null };
  });
});

describe('88 (review H1): more than 1,000 events keep their private fields', () => {
  it('every event, the oldest included, still has its client and fee', async () => {
    const { data, error } = await getEventPrivate(eventIds);
    expect(error).toBeNull();
    expect(data).toHaveLength(1200);
    const byId = new Map(data.map((r) => [r.event_id, r.private]));
    expect(byId.get('e0000')?.client_name).toBe('Client of e0000');
    expect(byId.get('e1199')?.fee).toBe(500);
  });
});

describe('88 (review M2): more than 1,000 lineup rows keep their fee', () => {
  it('600 events of 3 members: all 1,800 fees come back', async () => {
    const ids = eventIds.slice(0, 600);
    const { data, error } = await getEventMemberMoney(ids);
    expect(error).toBeNull();
    expect(data).toHaveLength(1800);
    expect(data.some((r) => r.event_id === 'e0599' && r.user_id === 'u3' && r.fee === 100)).toBe(true);
  });
});

describe('88 (review L6): a row read twice is kept once', () => {
  it('pages that overlap do not repeat a row', async () => {
    const pages = [
      Array.from({ length: 3 }, (_, i) => ({ id: `r${i}` })),
      [{ id: 'r2' }, { id: 'r3' }, { id: 'r4' }],
      [{ id: 'r5' }],
    ];
    let n = 0;
    const { data } = await readAllPages<{ id: string }>(async () => ({ data: pages[n++], error: null }), 3);
    expect(data.map((r) => r.id)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
  });
});
