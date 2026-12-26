/** Dec 26: the client's payment of a gig with no quote, written through the fee save (282). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { setGigPaid } from '../gigPayment';

const saved = () => rpc.mock.calls.filter(([fn]) => fn === 'bw_save_event_fees').map(([, args]) => args);
let gig: Record<string, unknown>;
beforeEach(() => {
  rpc.mockReset();
  gig = { fee: 600, payment_status: 'pending', deposit_paid: false };
  rpc.mockImplementation(async (fn: string) =>
    fn === 'bw_event_private' ? { data: [{ event_id: 'e1', private: gig }], error: null } : { data: 1, error: null, status: 200 });
});

describe('setGigPaid', () => {
  it('paid: only the payment is written, never the fee', async () => {
    expect((await setGigPaid('e1', true)).error).toBeNull();
    expect(saved()).toEqual([{ p_event_id: 'e1', p_request: expect.any(String), p_save: { payment_status: 'paid', members: [] } }]);
  });

  it('undo: back to not paid, or to part paid when the deposit had arrived', async () => {
    await setGigPaid('e1', false);
    gig.deposit_paid = true;
    await setGigPaid('e1', false);
    expect(saved().map((a) => a.p_save.payment_status)).toEqual(['pending', 'partial']);
  });

  it('undo with the gig not read writes nothing: a deposit would be lost', async () => {
    rpc.mockImplementation(async () => ({ data: null, error: { message: 'offline' } }));
    expect((await setGigPaid('e1', false)).error).toBeTruthy();
    expect(saved()).toEqual([]);
  });

  it('refused or never answered: an error', async () => {
    rpc.mockImplementation(async () => ({ data: null, error: { code: '42501', message: 'Only band admins' }, status: 403 }));
    expect((await setGigPaid('e1', true)).error).toBeTruthy();
    rpc.mockImplementation(async () => ({ data: null, error: { message: 'Failed to fetch' }, status: 0 }));
    expect((await setGigPaid('e1', true)).error).toBeTruthy();
  });
});
