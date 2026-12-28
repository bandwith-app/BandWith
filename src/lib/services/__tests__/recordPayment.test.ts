/** F10: a gig with a fee and a handshake, and the client pays a part of it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const writes: Record<string, unknown>[] = [];
let gig: Record<string, unknown>;
let rows: unknown[] = [{ id: 'e1' }];
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async () => ({ data: [{ event_id: 'e1', private: gig }], error: null }),
    from: () => ({
      update: (v: Record<string, unknown>) => {
        writes.push(v);
        if (rows.length) gig = { ...gig, ...v };
        const q = { eq: () => q, select: async () => ({ data: rows, error: null }) };
        return q;
      },
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  },
}));

import { moneyByMoment, paidGap } from '@/lib/paidAmount';
import { recordPayment, takeBackPayments } from '../gigPayment';

beforeEach(() => {
  writes.length = 0;
  rows = [{ id: 'e1' }];
  gig = { fee: 1800, payment_status: 'pending', deposit_paid: false, deposit_amount: null, paid_amount: null, paid_later_amount: null, kept_amount: null };
});

describe('recordPayment', () => {
  it('$500 of $1,800: a deposit received, the rest still to collect; Undo puts it back', async () => {
    const res = await recordPayment('e1', 500);
    expect(writes).toEqual([{ deposit_amount: 500, deposit_paid: true, payment_status: 'partial', kept_amount: null }]);
    await res.undo!();
    expect(gig).toMatchObject({ payment_status: 'pending', deposit_paid: false, deposit_amount: null });
  });

  it('a second part adds to it, and the last one pays the gig: each amount on its own side', async () => {
    await recordPayment('e1', 500);
    await recordPayment('e1', 300);
    expect(gig).toMatchObject({ deposit_amount: 800, payment_status: 'partial' });
    await recordPayment('e1', 1000);
    expect(gig).toMatchObject({ payment_status: 'paid', paid_amount: 1800, deposit_amount: 800, kept_amount: null });
    expect(moneyByMoment({ fee: 1800, paymentStatus: 'paid', paidAmount: 1800, deposit: 800 }, 80_000)).toEqual({ deposit: 80_000, rest: 100_000, later: 0 });
  });

  it('over the price, tips in it: what came in is what stays on record', async () => {
    await recordPayment('e1', 2000);
    expect(writes[0]).toEqual({ payment_status: 'paid', paid_amount: 2000, kept_amount: 2000 });
    expect(paidGap({ fee: 1800, paymentStatus: 'paid', paidAmount: 2000, keptAmount: 2000 })?.unsettled).toBe(false);
  });

  it('only $400 of a $500 deposit had come in: what comes now is not part of it', async () => {
    gig = { ...gig, deposit_paid: true, deposit_amount: 500, payment_status: 'partial', kept_amount: 400 };
    await recordPayment('e1', 1400);
    expect(writes[0]).toEqual({ payment_status: 'paid', paid_amount: 1800, kept_amount: null, paid_later_amount: 1400 });
  });

  it('marked paid, then the price went up: a part of the rest came in later', async () => {
    gig = { ...gig, fee: 2000, payment_status: 'paid', paid_amount: 1500 };
    await recordPayment('e1', 200);
    expect(writes[0]).toEqual({ paid_amount: 1700, paid_later_amount: 200, kept_amount: null });
  });

  it('it never came: nothing is received any more; refused by the database, it says so', async () => {
    await recordPayment('e1', 500);
    await takeBackPayments('e1');
    expect(gig).toMatchObject({ payment_status: 'pending', deposit_paid: false, deposit_amount: null });
    rows = [];
    expect((await recordPayment('e1', 500)).error).toBeTruthy();
  });
});
