/**
 * Block 7 review M5 (case 180, one total per currency): a gig's expense on a
 * gig saved in another currency read with the band's symbol and went into
 * Income / Expenses / Net. It now carries its gig's currency and counts apart.
 * Made-up band: a New York band in dollars with one gig in euros.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  transactions: [] as Record<string, unknown>[],
  events: [] as { id: string; currency: string | null }[],
}));

vi.mock('../../supabase', () => {
  const tx = () => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      gte: () => chain,
      lte: () => chain,
      order: () => chain,
      limit: () => chain,
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: db.transactions, error: null }).then(ok, ko),
    };
    return chain;
  };
  const events = () => ({
    select: () => ({
      in: async (_col: string, ids: string[]) => ({ data: db.events.filter((e) => ids.includes(e.id)), error: null }),
    }),
  });
  return {
    getSafeUser: async () => ({ data: { user: { id: 'u1' } } }),
    supabase: { from: (table: string) => (table === 'events' ? events() : tx()) },
  };
});

import { getFinancialStats, getTransactions } from '../transactions';

beforeEach(() => {
  db.transactions = [
    { id: 't1', band_id: 'b1', title: 'Wedding fee', amount: 3200, type: 'income', category: 'GIG', date: '2026-06-12' },
    { id: 't2', band_id: 'b1', title: 'Strings', amount: 45, type: 'expense', category: 'EQUIPMENT', date: '2026-06-13' },
    { id: 't3', band_id: 'b1', title: 'Van rental', amount: 180, type: 'expense', category: 'RENTAL', date: '2026-06-14', event_id: 'gig-usd' },
    { id: 't4', band_id: 'b1', title: 'Train to Lyon', amount: 120, type: 'expense', category: 'TRAVEL', date: '2026-10-16', event_id: 'gig-eur' },
  ];
  db.events = [
    { id: 'gig-usd', currency: 'USD' },
    { id: 'gig-eur', currency: 'eur' },
  ];
});

describe('the ledger, one total per currency (review M5)', () => {
  it('a gig expense on a euro gig stays out of the dollar totals and is counted apart', async () => {
    const { data, error } = await getFinancialStats('b1', 2026, undefined, 'USD');
    expect(error).toBeNull();
    expect(data!.totalIncome).toBe(3200);
    expect(data!.totalExpenses).toBe(225);
    expect(data!.netProfit).toBe(2975);
    expect(data!.otherTotals).toEqual([{ currency: 'EUR', totalIncome: 0, totalExpenses: 120, netProfit: -120 }]);
  });

  it('each row says its gig’s currency; a row on no gig has none (the band’s)', async () => {
    const { data } = await getTransactions('b1', { limit: 10 });
    const byId = new Map(data!.map((r) => [r.id, r.currency]));
    expect(byId.get('t1')).toBeNull();
    expect(byId.get('t3')).toBe('USD');
    expect(byId.get('t4')).toBe('EUR');
  });
});
