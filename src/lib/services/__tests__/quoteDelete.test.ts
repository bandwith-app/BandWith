/** 352 refuses to delete a quote with money on it: the app says so before asking, whatever the money was typed as. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ link: null as unknown, gig: null as unknown }));
vi.mock('@/lib/supabase', () => {
  const read = { select: () => read, eq: () => read, maybeSingle: async () => ({ data: h.link, error: null }) };
  return { supabase: { from: () => read } };
});
vi.mock('../quoteLinks', () => ({ getBalanceGig: async () => ({ data: h.gig, error: null }) }));
import { quoteDeleteFacts } from '../quoteDelete';

const gig = { id: 'g', status: 'confirmed', currency: 'USD', fee: 4700, deposit_paid: false, deposit_amount: 1410, payment_status: 'pending' };
const money = async () => (await quoteDeleteFacts('q')).data!.money;
beforeEach(() => Object.assign(h, { link: null, gig }));

describe('quoteDeleteFacts', () => {
  it('nothing in: none', async () => expect(await money()).toBeNull());
  it('paid besides the deposit, written only on the balance they were sent', async () => {
    h.link = { status: 'accepted', balance_sent: { other: 500 } };
    expect(await money()).toEqual({ amount: 500, currency: 'USD' });
    h.gig = { ...gig, deposit_paid: true };
    expect(await money()).toEqual({ amount: 1910, currency: 'USD' });
  });
  it('marked paid: the gig’s own sum, once', async () => {
    h.link = { status: 'accepted', balance_sent: { other: 500 } };
    h.gig = { ...gig, payment_status: 'paid', paid_amount: 4700 };
    expect(await money()).toEqual({ amount: 4700, currency: 'USD' });
  });
});
