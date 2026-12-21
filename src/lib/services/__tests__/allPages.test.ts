/**
 * Dec 20 feedback, block 4 (E4), case 88: the server answers at most 1,000
 * rows a request (PostgREST max-rows). With more lineup rows (or events) than
 * that, the app read only the first page: a member's later gigs were missing,
 * with no message. The events and the lineup are now read page by page.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const MAX_ROWS = 1000;
let tables: Record<string, Record<string, unknown>[]> = {};
const requests: { table: string; from?: number; to?: number }[] = [];

/** A table read the way PostgREST answers it: ordered, a range, never more than 1,000 rows. */
const query = (table: string) => {
  let from: number | undefined;
  let to: number | undefined;
  const orders: string[] = [];
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') {
        return (res: (v: unknown) => void) => {
          requests.push({ table, from, to });
          let rows = [...(tables[table] || [])];
          for (const col of [...orders].reverse()) rows.sort((a, b) => String(a[col] ?? '').localeCompare(String(b[col] ?? '')));
          if (from !== undefined) rows = rows.slice(from, (to ?? rows.length - 1) + 1);
          return res({ data: rows.slice(0, MAX_ROWS), error: null });
        };
      }
      return (...args: unknown[]) => {
        if (prop === 'range') {
          from = args[0] as number;
          to = args[1] as number;
        } else if (prop === 'order') {
          orders.push(String(args[0]));
        }
        return q;
      };
    },
  });
  return q;
};

vi.mock('@/lib/supabase', () => ({
  supabase: { from: (t: string) => query(t), rpc: vi.fn() },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));
vi.mock('../eventPrivate', async (orig) => ({
  ...(await orig<typeof import('../eventPrivate')>()),
  attachEventPrivate: async (rows: unknown[]) => rows,
}));

import { getEvents, getLineupRows } from '../events';

const pad = (n: number) => String(n).padStart(4, '0');

beforeEach(() => {
  requests.length = 0;
  // 230 gigs, 1,190 lineup rows (the reproduction): the member is on every gig, last row of each.
  const events = Array.from({ length: 230 }, (_, i) => ({ id: `e${pad(i)}`, band_id: 'b1', title: `Gig ${i}`, event_date: `2099-01-01` }));
  const lineup: Record<string, unknown>[] = [];
  events.forEach((e, i) => {
    const others = i < 40 ? 5 : 4; // 40 × 6 + 190 × 5 = 1,190
    for (let k = 0; k < others; k++) lineup.push({ id: `m${e.id}-${k}`, event_id: e.id, user_id: `u${k}`, status: 'confirmed' });
    lineup.push({ id: `m${e.id}-z`, event_id: e.id, user_id: 'me', status: 'confirmed' });
  });
  tables = { events, event_members: lineup };
});

describe('88: every page is read', () => {
  it('getLineupRows returns all 1,190 lineup rows, the member on all 230 gigs', async () => {
    const ids = tables.events.map((e) => String(e.id));
    const { data, error } = await getLineupRows(ids, 'event_id, user_id, status, id, responded_at');
    expect(error).toBeNull();
    expect(data).toHaveLength(1190);
    expect(new Set(data.filter((r: any) => r.user_id === 'me').map((r: any) => r.event_id)).size).toBe(230);
    expect(requests.filter((r) => r.table === 'event_members').length).toBeGreaterThan(1);
  });

  it('getEvents returns every event past the first 1,000', async () => {
    tables.events = Array.from({ length: 1234 }, (_, i) => ({ id: `e${pad(i)}`, band_id: 'b1', title: `Gig ${i}`, event_date: `2099-01-01` }));
    const { data, error } = await getEvents(['b1'], { userId: 'me' });
    expect(error).toBeNull();
    expect(data).toHaveLength(1234);
    expect(new Set((data || []).map((e) => e.id)).size).toBe(1234);
  });

  it('a short answer is the last page: one request for a small band', async () => {
    tables.events = tables.events.slice(0, 12);
    const { data } = await getEvents(['b1'], { userId: 'me' });
    expect(data).toHaveLength(12);
    expect(requests.filter((r) => r.table === 'events')).toHaveLength(1);
  });
});
