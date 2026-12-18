/**
 * Codex delta 12-17 (M1, rev 2 #6): Home falls back to the dashboard's own
 * sums (getEventStats) when the event list is empty or not loaded yet. A USD
 * band with a $1,000 and a €1,000 gig read "$2,000" there: the sums are in the
 * band's currency now, a gig in another one apart (as on Home).
 */
import { describe, it, expect, vi } from 'vitest';

const year = new Date().getFullYear();
const rows = [
  { id: 'g-usd', status: 'confirmed', event_date: `${year}-01-10`, event_type: 'gig', currency: 'USD' },
  { id: 'g-eur', status: 'completed', event_date: `${year}-01-12`, event_type: 'gig', currency: 'EUR' },
  { id: 'g-none', status: 'confirmed', event_date: `${year}-01-14`, event_type: 'gig', currency: null },
];
const fees: Record<string, number> = { 'g-usd': 1000, 'g-eur': 1000, 'g-none': 500 };

function chain(data: unknown) {
  const q: any = {
    select: () => q, eq: () => q, gte: () => q, lte: () => q,
    maybeSingle: () => Promise.resolve({ data, error: null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(res),
  };
  return q;
}
vi.mock('../../supabase', () => ({
  supabase: { from: (t: string) => chain(t === 'bands' ? { pricing_currency: 'USD' } : rows) },
  getSafeUser: async () => ({ data: { user: null } }),
}));
vi.mock('../eventPrivate', async (orig) => {
  const real = await orig<typeof import('../eventPrivate')>();
  return {
    ...real,
    getEventPrivate: async (ids: string[]) => ({ data: ids.map((id) => ({ event_id: id, private: { fee: fees[id] } })), error: null }),
  };
});

import { getEventStats } from '../events';

describe("the dashboard's revenue (Codex rev 2 #6)", () => {
  it("sums the band's currency only and keeps the others apart", async () => {
    const { data, error } = await getEventStats('band-usd');
    expect(error).toBeNull();
    expect(data?.totalRevenue).toBe(1500);
    expect(data?.otherRevenue).toEqual({ EUR: 1000 });
    // r3 #6: the sums say which currency they are in.
    expect(data?.currency).toBe('USD');
  });
});
