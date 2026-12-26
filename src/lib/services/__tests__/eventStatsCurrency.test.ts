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
// Review M3: the member's own rows (event_members with their gig), on gigs already played.
const memberRows = [
  { event_id: 'g-usd', status: 'confirmed', events: { band_id: 'band-usd', event_date: `${year}-01-10`, status: 'completed', event_type: 'gig', created_by: 'x', currency: 'USD' } },
  { event_id: 'g-eur', status: 'confirmed', events: { band_id: 'band-usd', event_date: `${year}-01-12`, status: 'completed', event_type: 'gig', created_by: 'x', currency: 'EUR' } },
  { event_id: 'g-none', status: 'confirmed', events: { band_id: 'band-usd', event_date: `${year}-01-14`, status: 'completed', event_type: 'gig', created_by: 'x', currency: null } },
];
const ownFees: Record<string, number> = { 'g-usd': 300, 'g-eur': 250, 'g-none': 100 };

function chain(data: unknown) {
  const q: any = {
    select: () => q, eq: () => q, gte: () => q, lte: () => q, or: () => q,
    maybeSingle: () => Promise.resolve({ data, error: null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(res),
  };
  return q;
}
vi.mock('../../supabase', () => ({
  supabase: { from: (t: string) => chain(t === 'bands' ? { pricing_currency: 'USD' } : t === 'event_members' ? memberRows : rows) },
  getSafeUser: async () => ({ data: { user: null } }),
}));
vi.mock('../eventPrivate', async (orig) => {
  const real = await orig<typeof import('../eventPrivate')>();
  return {
    ...real,
    getEventPrivate: async (ids: string[]) => ({ data: ids.map((id) => ({ event_id: id, private: { fee: fees[id] } })), error: null }),
  };
});

vi.mock('../eventMemberMoney', () => ({
  getEventMemberMoney: async () => ({ data: Object.entries(ownFees).map(([event_id, fee]) => ({ event_id, user_id: 'me', fee })), error: null }),
}));

import { getEventStats, getMemberPersonalStats } from '../events';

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

describe("a member's Total earned (review M3)", () => {
  it("sums their fees in the band's currency only; the euro gig apart", async () => {
    // Played gigs: the test runs on any day, so every gig is dated before today only in January's
    // rows above; pick a date after them.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(year, 1, 1, 12));
    try {
      const { data, error } = await getMemberPersonalStats('band-usd', 'me');
      expect(error).toBeNull();
      expect(data?.totalEarned).toBe(400);
      expect(data?.otherEarned).toEqual({ EUR: 250 });
    } finally {
      vi.useRealTimers();
    }
  });
});
