/**
 * bw_member_stats on the client (223): "paid" is only closed payouts and
 * "sent" is money marked by an admin and not confirmed. A database before
 * 223 answers without "sent": zero, never NaN.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { getMemberStats } from '../memberStats';

const row = { user_id: 'u1', is_active: true, gigs_played: 5, gigs_upcoming: 1, rehearsals: 1, declined: 0, pending: 0, earned: '1150.00', paid: '600.00' };

beforeEach(() => rpc.mockReset());

describe('getMemberStats', () => {
  it('reads paid and sent as numbers', async () => {
    rpc.mockResolvedValue({ data: [{ ...row, sent: '250.00' }], error: null });
    const out = await getMemberStats('b1', '2026-01-01', '2026-12-31', '2026-12-06');
    expect(rpc).toHaveBeenCalledWith('bw_member_stats', { p_band_id: 'b1', p_from: '2026-01-01', p_to: '2026-12-31', p_today: '2026-12-06' });
    expect(out.error).toBeNull();
    expect(out.data).toEqual([{ user_id: 'u1', is_active: true, gigs_played: 5, gigs_upcoming: 1, rehearsals: 1, declined: 0, pending: 0, earned: 1150, paid: 600, sent: 250 }]);
  });

  it('a database before 223 has no "sent": zero', async () => {
    rpc.mockResolvedValue({ data: [row], error: null });
    const out = await getMemberStats('b1', '2026-01-01', '2026-12-31', '2026-12-06');
    expect(out.data[0].sent).toBe(0);
    expect(out.data[0].paid).toBe(600);
  });

  it('an error comes back as an error, with no rows', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const out = await getMemberStats('b1', '2026-01-01', '2026-12-31', '2026-12-06');
    expect(out.data).toEqual([]);
    expect(out.error?.message).toBe('boom');
  });
});
