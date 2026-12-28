/** Walk N3: the server answers 1,000 rows at most and says nothing about the rest. */
import { describe, expect, it, vi } from 'vitest';

const MAX_ROWS = 1000;
const tables = vi.hoisted(() => ({} as Record<string, Record<string, unknown>[]>));
vi.mock('@/lib/supabase', () => {
  const query = (table: string) => {
    let from = 0;
    let to = Infinity;
    const q: any = new Proxy({}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          return (res: (v: unknown) => void) => res({ data: (tables[table] ?? []).slice(from, Math.min(to + 1, from + MAX_ROWS)), error: null });
        }
        if (prop === 'maybeSingle' || prop === 'single') return () => Promise.resolve({ data: null, error: null });
        if (prop === 'range') return (a: number, b: number) => { from = a; to = b; return q; };
        if (prop === 'limit') return (n: number) => { to = n - 1; return q; };
        return () => q;
      },
    });
    return q;
  };
  return {
    supabase: { from: query, rpc: async () => ({ data: [], error: null }), auth: { getSession: async () => ({ data: { session: null } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});

import { getSongs } from '../songs';
import { getQuotes, getQuoteStats } from '../quotes';
import { getTransactions, getFinancialStats } from '../transactions';
import { bandOpen } from '../../openMoney';

const many = (n: number, row: (i: number) => Record<string, unknown>) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, ...row(i) }));
const BAND = 'b1';

describe('past 1,000 rows', () => {
  it('every song comes back, with all columns or the list ones', async () => {
    tables.songs = many(1300, (i) => ({ band_id: BAND, title: `Song ${i}` }));
    expect((await getSongs(BAND)).data).toHaveLength(1300);
    expect((await getSongs(BAND, { columns: 'list' })).data).toHaveLength(1300);
    expect((await getSongs(BAND, { limit: 5 })).data).toHaveLength(5);
  });
  it('every quote comes back and is counted', async () => {
    tables.quotes = many(1200, () => ({ band_id: BAND, status: 'sent', total: 10, currency: 'USD', valid_until: null, event_date: null }));
    expect((await getQuotes(BAND)).data).toHaveLength(1200);
    expect((await getQuotes(BAND, { limit: 5 })).data).toHaveLength(5);
    expect((await getQuoteStats(BAND)).data?.totalQuotes).toBe(1200);
  });
  it('every payment comes back and is added up', async () => {
    tables.transactions = many(1100, () => ({ band_id: BAND, type: 'income', amount: 1, date: '2027-01-02', event_id: null }));
    expect((await getTransactions(BAND)).data).toHaveLength(1100);
    expect((await getTransactions(BAND, { limit: 10 })).data).toHaveLength(10);
    expect((await getFinancialStats(BAND, 2027, undefined, 'USD')).data?.totalIncome).toBe(1100);
  });
  it('a band about to be deleted: every date still to come is counted', async () => {
    tables.events = many(1500, () => ({ event_date: '2099-01-01', status: 'confirmed', event_type: 'gig' }));
    expect((await bandOpen(BAND, 'me')).dates).toBe(1500);
  });
});
