import { describe, it, expect, vi, beforeEach } from 'vitest';

// 260 (audit 12-17, 01 #4): create and extend carry a request id, so a retry
// after a lost answer is done once by the server.
const db = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => db.rpc(...a) } }));

import { createResidency, extendResidency } from '../residency';

const series = { title: 'Blue Note', venue_name: 'Blue Note', weekdays: [5, 6], start_date: '2026-12-19', count: 4 } as Parameters<typeof createResidency>[1];
const lineup = [{ user_id: 'u-ada', role: 'Vocals', fee: 300 }];
const REQ = '11111111-1111-4111-8111-111111111111';

beforeEach(() => db.rpc.mockReset());

describe('residency RPCs: the request id (260)', () => {
  it('create sends the request id it is given', async () => {
    db.rpc.mockResolvedValue({ data: { series_id: 's1', event_ids: [], nights: 4, first: '2026-12-19', last: '2026-12-27' }, error: null });
    const r = await createResidency('b1', series, lineup, REQ);
    expect(r.data?.series_id).toBe('s1');
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith('bw_create_gig_series', expect.objectContaining({ p_band_id: 'b1', p_request_id: REQ }));
  });

  it('extend sends the request id it is given', async () => {
    db.rpc.mockResolvedValue({ data: { series_id: 's1', event_ids: ['a'], nights: 1, last: '2027-01-08' }, error: null });
    await extendResidency('s1', { count: 1 }, REQ);
    expect(db.rpc).toHaveBeenCalledWith('bw_extend_gig_series', { p_series_id: 's1', p_until: null, p_count: 1, p_request_id: REQ });
  });

  it('without a request id the calls are as before', async () => {
    db.rpc.mockResolvedValue({ data: {}, error: null });
    await createResidency('b1', series, lineup);
    await extendResidency('s1', { endDate: '2027-02-01' });
    expect(db.rpc.mock.calls[0][1]).not.toHaveProperty('p_request_id');
    expect(db.rpc.mock.calls[1][1]).toEqual({ p_series_id: 's1', p_until: '2027-02-01', p_count: null });
  });

  it('a database that has no p_request_id yet (260 not applied): the call goes again without it', async () => {
    db.rpc
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_create_gig_series(p_band_id, p_lineup, p_request_id, p_series) in the schema cache' } })
      .mockResolvedValueOnce({ data: { series_id: 's1', event_ids: [], nights: 4, first: '2026-12-19', last: '2026-12-27' }, error: null });
    const r = await createResidency('b1', series, lineup, REQ);
    expect(r.error).toBeNull();
    expect(r.data?.series_id).toBe('s1');
    expect(db.rpc).toHaveBeenCalledTimes(2);
    expect(db.rpc.mock.calls[1][1]).not.toHaveProperty('p_request_id');
  });

  it('any other error is returned as it is, with no second call', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'residency_admins_only' } });
    const r = await extendResidency('s1', { count: 2 }, REQ);
    expect(r.error?.message).toBe('residency_admins_only');
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
});
