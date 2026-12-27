/** Dec 26: the client's payment of a gig with no quote, written through the fee save (282). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const writes: Record<string, unknown>[] = [];
let rows: unknown[] = [{ id: 'e1' }];
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({
      update: (v: Record<string, unknown>) => {
        writes.push(v);
        if (rows.length) gig = { ...gig, ...v };
        const q = { eq: () => q, select: async () => ({ data: rows, error: null }) };
        return q;
      },
      // No quote behind the gig: its own deposit counts.
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  },
}));

import { moneyByMoment, paidGap } from '@/lib/paidAmount';
import { setGigPaid, setKept, setRestPaid, setSaidPaid } from '../gigPayment';

const saved = () => rpc.mock.calls.filter(([fn]) => fn === 'bw_save_event_fees').map(([, args]) => args);
let gig: Record<string, unknown>;
beforeEach(() => {
  rpc.mockReset();
  writes.length = 0;
  rows = [{ id: 'e1' }];
  gig = { fee: 600, payment_status: 'pending', deposit_paid: false };
  rpc.mockImplementation(async (fn: string, args: { p_save?: { payment_status?: string } }) => {
    if (fn === 'bw_event_private') return { data: [{ event_id: 'e1', private: gig }], error: null };
    // 338: the answer starts again with the payment.
    const payment_status = args.p_save?.payment_status;
    gig = { ...gig, payment_status, ...('kept_amount' in gig ? { paid_amount: payment_status === 'paid' ? gig.fee : null, paid_later_amount: null, kept_amount: null } : {}) };
    return { data: 1, error: null, status: 200 };
  });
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

describe('what was paid when it isn’t the price (338)', () => {
  beforeEach(() => {
    gig = { fee: 700, payment_status: 'paid', deposit_paid: false, paid_on: '2025-12-20', paid_amount: 600, paid_later_amount: null, paid_later_on: null, kept_amount: null };
  });

  it('the rest came in: today’s part apart, and Undo puts back what was there', async () => {
    const done = await setRestPaid('e1');
    expect(done.error).toBeNull();
    await done.undo!();
    expect(writes).toEqual([
      { paid_amount: 700, paid_later_amount: 100, kept_amount: null },
      { paid_amount: 600, paid_later_amount: null, paid_later_on: null, kept_amount: null },
    ]);
    // Somebody answered meanwhile: nothing more is recorded.
    gig.paid_amount = 700;
    expect((await setRestPaid('e1')).error).toBeNull();
    expect(writes).toHaveLength(2);
  });

  it('an admin says how much: over the price it is kept as the answer', async () => {
    await setSaidPaid('e1', 700);
    gig = { ...gig, fee: 500 };
    await setSaidPaid('e1', 600);
    // With the price it was said at: no other device asks again for the same one.
    expect(writes).toEqual([
      { paid_amount: 700, kept_amount: null, internal_notes: 'Payment answered at the price of: 700' },
      { paid_amount: 600, kept_amount: 600, internal_notes: 'Payment answered at the price of: 500' },
    ]);
  });

  describe('paid after an answer about a deposit of $800', () => {
    beforeEach(() => {
      gig = { fee: 900, payment_status: 'partial', deposit_paid: true, deposit_amount: 800, kept_amount: 500 };
    });

    it('$500, then the other $400: each on its own day, and no answer left to silence a later question', async () => {
      await setGigPaid('e1', true);
      expect(writes).toEqual([{ paid_amount: 900, kept_amount: null, paid_later_amount: 400 }]);
      const g = { fee: 900, paymentStatus: 'paid', paidAmount: 900, paidLaterAmount: 400, keptAmount: null, deposit: 800 };
      expect(moneyByMoment(g, 80000)).toEqual({ deposit: 50000, rest: 0, later: 40000 });
      expect(paidGap({ ...g, fee: 400 })).toMatchObject({ paid: 900, price: 400, unsettled: true });
    });

    it('still under that deposit: the answer stays, or $800 would be asked about at once', async () => {
      gig.fee = 600;
      await setGigPaid('e1', true);
      expect(writes).toEqual([{ paid_amount: 600, kept_amount: 600, paid_later_amount: 100 }]);
    });

    it('nothing more came in: nothing is a later payment', async () => {
      gig.fee = 500;
      await setGigPaid('e1', true);
      expect(writes).toEqual([{ paid_amount: 500, kept_amount: 500 }]);
    });
  });

  it('some of the later part given back: the rest of it keeps its own day, also with Undo', async () => {
    gig = { fee: 600, payment_status: 'paid', deposit_paid: true, deposit_amount: 500, paid_amount: 900, paid_later_amount: 400, paid_later_on: '2025-12-28', kept_amount: null };
    const done = await setSaidPaid('e1', 600);
    // 338 puts today's day on a changed amount: its own day is written after it.
    expect(writes).toEqual([{ paid_amount: 600, paid_later_amount: 100, kept_amount: null, internal_notes: expect.any(String) }, { paid_later_on: '2025-12-28' }]);
    writes.length = 0;
    await done.undo!();
    expect(writes).toEqual([{ paid_amount: 900, paid_later_amount: 400, paid_later_on: '2025-12-28', kept_amount: null, internal_notes: null }, { paid_later_on: '2025-12-28' }]);
  });

  it('marked not paid by mistake: Undo gives back the amount and its day, not today’s price', async () => {
    const done = await setGigPaid('e1', false);
    await done.undo!();
    expect(writes).toEqual([{ payment_status: 'paid', paid_on: '2025-12-20', paid_amount: 600, paid_later_amount: null, paid_later_on: null, kept_amount: null }]);
  });

  it('before 338 the same Undo writes only the payment', async () => {
    gig = { fee: 600, payment_status: 'paid', deposit_paid: false };
    const done = await setGigPaid('e1', false);
    await done.undo!();
    expect(writes).toEqual([]);
    expect(saved().map((a) => a.p_save.payment_status)).toEqual(['pending', 'paid']);
  });

  it('0 rows written is a refusal, never "saved"', async () => {
    rows = [];
    expect((await setKept('e1', 100)).error).toBeTruthy();
    expect((await setRestPaid('e1')).error).toBeTruthy();
  });
});
