/**
 * Plan F6: reading the rows of the money overview (bw_money_overview, 212).
 * Admins only on the server; a database before 212 is "missing", never an
 * error, so Analytics keeps its older cards.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpc, tables } = vi.hoisted(() => ({ rpc: vi.fn(), tables: {} as Record<string, { data: unknown; error: unknown }> }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc,
    from: (table: string) => {
      const chain: any = new Proxy({}, { get: (_o, k) => (k === 'then' ? (f: any, r: any) => Promise.resolve(tables[table] ?? { data: [], error: null }).then(f, r) : () => chain) });
      return chain;
    },
  },
}));
vi.mock('../payouts', () => ({ getPayoutReceipts: async () => ({ data: [], supported: true, error: null }) }));

import { getMoneyFlow, getMoneyOverviewRows } from '../moneyOverview';
import { setActiveCurrency } from '@/lib/currency';

beforeEach(() => {
  rpc.mockReset();
  for (const k of Object.keys(tables)) delete tables[k];
});

describe('getMoneyOverviewRows', () => {
  it('asks for the band and the period and reads the rows', async () => {
    rpc.mockResolvedValue({ data: { gigs: [{ id: 'g', title: 'Gig', event_date: '2026-07-04', status: 'confirmed', event_type: 'club', fee: '1500.00' }], payouts: [], deputies: [], expenses: [] }, error: null });
    const res = await getMoneyOverviewRows('band-1', '2026-01-01', '2026-12-31');
    expect(rpc).toHaveBeenCalledWith('bw_money_overview', { p_band_id: 'band-1', p_from: '2026-01-01', p_to: '2026-12-31' });
    expect(res.missing).toBe(false);
    expect(res.error).toBeNull();
    expect(res.data?.gigs[0]).toMatchObject({ id: 'g', fee: 1500, date: '2026-07-04' });
  });

  it('a database before 212 is missing, not an error', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_money_overview' } });
    expect(await getMoneyOverviewRows('band-1', '2026-01-01', '2026-12-31')).toEqual({ data: null, missing: true, error: null });
  });

  it('privacy: the refusal a member gets is an error and carries no rows', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Only band admins can read the money overview' } });
    const res = await getMoneyOverviewRows('band-1', '2026-01-01', '2026-12-31');
    expect(res.data).toBeNull();
    expect(res.missing).toBe(false);
    expect(res.error?.message).toMatch(/Only band admins/);
  });

  it('the year-end papers and the past gigs don’t depend on the income typed by hand; the totals do', async () => {
    rpc.mockResolvedValue({ data: { gigs: [], payouts: [], deputies: [], expenses: [] }, error: null });
    tables.transactions = { data: null, error: new Error('typed income unreadable') };
    expect((await getMoneyOverviewRows('band-1', '2026-01-01', '2026-12-31')).error).toBeNull();
    const totals = await getMoneyOverviewRows('band-1', '2026-01-01', '2026-12-31', { typedIncome: true });
    expect(totals.data).toBeNull();
    expect(totals.error?.message).toBe('typed income unreadable');
  });

  it('a network failure is an error, never empty numbers', async () => {
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    const res = await getMoneyOverviewRows('band-1', '2026-01-01', '2026-12-31');
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe('Failed to fetch');
  });
});

describe('getMoneyFlow: Money flow reads what Analytics reads', () => {
  const year = new Date().getFullYear();
  const answer = {
    data: { gigs: [{ id: 'g', title: 'Club night', event_date: `${year}-01-04`, status: 'completed', event_type: 'club', currency: 'USD', fee: 900, payment_status: 'paid', paid_on: `${year}-01-05` }], payouts: [{ event_id: 'g', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: `${year}-01-06T12:00:00Z`, paid_on: `${year}-01-06` }], deputies: [], expenses: [] },
    error: null,
  };
  beforeEach(() => {
    setActiveCurrency('USD', 'band-1', true);
    rpc.mockResolvedValue(answer);
  });

  it('the client’s payment on the gig, the payout sent and the typed income are all in', async () => {
    tables.transactions = { data: [{ id: 't', type: 'income', title: 'T-shirts', category: 'MERCHANDISE', amount: '120.50', date: `${year}-01-08`, event_id: null }], error: null };
    const res = await getMoneyFlow('band-1');
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ year, in: 1020.5, out: 300, left: 720.5, sent: 300 });
    expect(rpc).toHaveBeenCalledWith('bw_money_overview', { p_band_id: 'band-1', p_from: `${year - 2}-01-01`, p_to: `${year}-12-31` });
  });

  it('typed income that can’t be read is an error, never a total of the rest', async () => {
    tables.transactions = { data: null, error: { message: 'boom' } };
    const res = await getMoneyFlow('band-1');
    expect(res.data).toBeNull();
    expect(res.error).toBeTruthy();
  });

  it('gigs that can’t be read are an error too', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    expect((await getMoneyFlow('band-1')).data).toBeNull();
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'missing' } });
    expect((await getMoneyFlow('band-1')).error).toBeTruthy();
  });
});
