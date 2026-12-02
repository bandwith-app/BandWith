/**
 * Plan F6: reading the rows of the money overview (bw_money_overview, 212).
 * Admins only on the server; a database before 212 is "missing", never an
 * error, so Analytics keeps its older cards.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

import { getMoneyOverviewRows } from '../moneyOverview';

beforeEach(() => {
  rpc.mockReset();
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

  it('a network failure is an error, never empty numbers', async () => {
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    const res = await getMoneyOverviewRows('band-1', '2026-01-01', '2026-12-31');
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe('Failed to fetch');
  });
});
