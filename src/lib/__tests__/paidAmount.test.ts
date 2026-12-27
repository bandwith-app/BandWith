/**
 * A gig marked paid counted as paid in full at whatever price it has now: $600 paid, the price raised to $700, and
 * Money, the CSV and the gig said $700 collected with nobody asked for the other $100; $6,000 typed for $600 and put
 * right stayed money collected. With 338 what was paid is on record, and one rule reads it everywhere.
 */
import { describe, expect, it } from 'vitest';
import { clientPayments, moneyOverview, parseOverviewRows, receivedInYear } from '@/lib/moneyOverview';
import { incomeCsv, type ExportLabels } from '@/lib/moneyExports';
import { pastPayState, pastYearMoney } from '@/lib/pastPayment';
import { inHandCents, moneyByMoment, paidGap, paidGigOf, paidInFull, restPaid, saidPaid } from '@/lib/paidAmount';

const labels = new Proxy({ methods: {} } as Record<string, unknown>, { get: (o, k) => o[k as string] ?? String(k) }) as unknown as ExportLabels;
const gig = (over: Record<string, unknown>) => ({
  id: 'g', title: 'Rooftop Session', event_date: '2025-12-19', status: 'completed', event_type: 'gig', currency: 'USD', fee: 700, deposit_amount: null, deposit_paid: false,
  payment_status: 'paid', paid_on: '2025-12-20', client_name: 'Harbor Room', ...over,
});
const rowsOf = (over: Record<string, unknown>) => parseOverviewRows({ gigs: [gig(over)], payouts: [], deputies: [], expenses: [] });
const over = (o: Record<string, unknown>, year = 2025) => moneyOverview(rowsOf(o), { year, today: '2026-01-20', currency: 'USD' });

describe('a price raised after it was paid', () => {
  it('only what was paid is collected, and the rest is asked, in Money, the CSV and Past events', () => {
    const o = over({ paid_amount: 600 });
    expect(o.totals).toMatchObject({ booked: 700, collected: 600, toCollect: 100 });
    expect(o.owing).toMatchObject([{ eventId: 'g', due: 100, state: 'collect', rest: true, asked: false }]);
    expect(incomeCsv(rowsOf({ paid_amount: 600 }), 2025, labels, 'USD')).toContain('total,600.00,USD');
    const past = { eventId: 'g', status: 'COMPLETED', date: '2025-12-19', price: '700', paymentStatus: 'paid', paidAmount: 600 };
    expect(pastPayState(past, true, {})).toEqual({ kind: 'client', paid: false });
    expect(pastYearMoney([past], { year: '2025', manages: () => true, ownFee: {}, ownPaid: {}, mainCurrency: 'USD' })).toMatchObject({ received: 600, toCollect: 100 });
  });

  it('a balance the client was sent before is closed: the rest is not late by its date', () => {
    expect(over({ paid_amount: 600, quote_id: 'q', balance: { amount: 600, due_date: '2025-12-31', sent_at: '2025-12-01T10:00:00Z' } }).owing).toMatchObject([{ due: 100, state: 'collect', asked: false, dueDate: null, invoice: null }]);
  });

  it('the rest came in January: December keeps its $600, January has its $100', () => {
    const later = { paid_amount: 700, paid_later_amount: 100, paid_later_on: '2026-01-09' };
    expect(clientPayments(rowsOf(later)).map((p) => [p.kind, p.date, p.amount])).toEqual([['payment', '2025-12-20', 600], ['balance', '2026-01-09', 100]]);
    expect([receivedInYear(rowsOf(later), '2025', 'USD'), receivedInYear(rowsOf(later), '2026', 'USD')]).toEqual([{ USD: 600 }, { USD: 100 }]);
    expect(over(later).owing).toEqual([]);
  });

  it('with a deposit the three parts keep their own days', () => {
    expect(clientPayments(rowsOf({ deposit_amount: 200, deposit_paid: true, deposit_paid_on: '2025-11-02', paid_amount: 700, paid_later_amount: 100, paid_later_on: '2026-01-09' })).map((p) => [p.kind, p.date, p.amount]))
      .toEqual([['deposit', '2025-11-02', 200], ['balance', '2025-12-20', 400], ['balance', '2026-01-09', 100]]);
  });

  it('marking the rest as paid, and saying it was all paid, write what keeps the days true', () => {
    expect(restPaid({ fee: 700, paymentStatus: 'paid', paidAmount: 600 })).toEqual({ paid_amount: 700, paid_later_amount: 100, kept_amount: null });
    // A second rest adds to the first.
    expect(restPaid({ fee: 800, paymentStatus: 'paid', paidAmount: 700, paidLaterAmount: 100 })).toEqual({ paid_amount: 800, paid_later_amount: 200, kept_amount: null });
    expect(saidPaid({ fee: 700, paymentStatus: 'paid' }, 700)).toEqual({ paid_amount: 700, kept_amount: null });
  });
});

describe('a price lowered after it was marked paid', () => {
  it('not settled: the price is what counts, nobody owes anything, and Money says which gig it is', () => {
    const o = over({ fee: 600, paid_amount: 6000 });
    expect(o.totals).toMatchObject({ booked: 600, collected: 600, toCollect: 0 });
    expect(o.owing).toEqual([]);
    expect(o.unsettled).toEqual([{ eventId: 'g', title: 'Rooftop Session', client: 'Harbor Room', currency: null, paid: 6000, price: 600 }]);
    expect(incomeCsv(rowsOf({ fee: 600, paid_amount: 6000 }), 2025, labels, 'USD')).toContain('total,600.00,USD');
  });

  it('answered: what the client paid counts, more or less than the price', () => {
    expect(saidPaid({ fee: 500, paymentStatus: 'paid' }, 600)).toEqual({ paid_amount: 600, kept_amount: 600 });
    // Only a deposit came in: the answer is what the band has of it. With the gig paid, a deposit over the answer is answered too.
    expect(saidPaid({ fee: 200, paymentStatus: 'partial', deposit: 300 }, 300)).toEqual({ kept_amount: 300 });
    expect(saidPaid({ fee: 200, paymentStatus: 'paid', paidAmount: 200, deposit: 300 }, 200)).toEqual({ paid_amount: 200, kept_amount: 200 });
    const more = over({ fee: 500, paid_amount: 600, kept_amount: 600 });
    expect([more.totals.collected, more.unsettled, more.totals.toCollect]).toEqual([600, [], 0]);
    expect(paidGap({ fee: 500, paymentStatus: 'paid', paidAmount: 600, keptAmount: 600 })).toMatchObject({ paid: 600, owed: 0, unsettled: false });
    expect(over({ fee: 600, paid_amount: 450 }).totals).toMatchObject({ collected: 450, toCollect: 150 });
  });
});

describe('how much was kept of a cancelled gig', () => {
  const off = { status: 'cancelled', payment_status: 'partial', paid_on: null, deposit_amount: 300, deposit_paid: true, deposit_paid_on: '2025-11-02' };
  const got = (o: Record<string, unknown>) => receivedInYear(rowsOf(o), '2025', 'USD');
  it('all of it until an admin says how much; then that, on the day it came in', () => {
    expect([got(off), got({ ...off, kept_amount: 150 }), got({ ...off, kept_amount: 0 })]).toEqual([{ USD: 300 }, { USD: 150 }, {}]);
    expect(got({ status: 'cancelled', fee: 0, paid_amount: 600 })).toEqual({ USD: 600 });
    expect(got({ status: 'cancelled', fee: 600, paid_amount: 6000 })).toEqual({ USD: 6000 });
    expect(got({ status: 'cancelled', paid_amount: 600, kept_amount: 150 })).toEqual({ USD: 150 });
  });
  it('what was given back leaves the last money that came in, and Past events agrees', () => {
    expect(moneyByMoment({ fee: 700, paymentStatus: 'paid', cancelled: true, paidAmount: 700, paidLaterAmount: 100, keptAmount: 350 }, 20000)).toEqual({ deposit: 20000, rest: 15000, later: 0 });
    const past = { eventId: 'g', status: 'DRAFT', cancelled: true, date: '2025-12-19', price: '700', paymentStatus: 'partial', depositPaid: true, depositAmount: 300, keptAmount: 150 };
    expect(pastYearMoney([past], { year: '2025', manages: () => true, ownFee: {}, ownPaid: {}, mainCurrency: 'USD' })).toMatchObject({ received: 150, toCollect: 0 });
  });
});

it('a database before 338, or nothing on record: paid at its price, as it was', () => {
  for (const paid_amount of [undefined, null]) {
    expect(over({ paid_amount }).totals).toMatchObject({ collected: 700, toCollect: 0 });
    const g = paidGigOf({ fee: '700', payment_status: 'paid', paid_amount });
    expect([paidInFull(g), paidGap(g), inHandCents(g, 0)]).toEqual([true, null, 70000]);
  }
});

it('no price any more: what was paid is asked about, and nothing is when nothing was', () => {
  expect(paidGap(paidGigOf({ fee: null, payment_status: 'paid', paid_amount: 600 }))).toEqual({ paid: 600, price: 0, owed: 0, unsettled: true });
  expect(paidGap(paidGigOf({ fee: null, payment_status: 'paid', paid_amount: null }))).toBeNull();
  expect(saidPaid({ fee: 0, paymentStatus: 'paid' }, 0)).toEqual({ paid_amount: 0, kept_amount: null });
});

it('what was given back comes off what came last, then off the deposit', () => {
  // $500 with the deposit, $400 later, and the price lowered.
  const g = (fee: number) => ({ fee, paymentStatus: 'paid', paidAmount: 900, paidLaterAmount: 400, deposit: 500 });
  const after = (fee: number, said: number) => {
    const v = saidPaid(g(fee), said);
    return [v, moneyByMoment({ ...g(fee), paidAmount: v.paid_amount, paidLaterAmount: 'paid_later_amount' in v ? v.paid_later_amount : 400, keptAmount: v.kept_amount }, 50000)];
  };
  expect(after(600, 600)).toEqual([{ paid_amount: 600, paid_later_amount: 100, kept_amount: null }, { deposit: 50000, rest: 0, later: 10000 }]);
  expect(after(400, 400)).toEqual([{ paid_amount: 400, paid_later_amount: null, kept_amount: 400 }, { deposit: 40000, rest: 0, later: 0 }]);
  // Less than the deposit, at a price above it: the client's page has to say it too.
  expect(after(600, 400)).toEqual([{ paid_amount: 400, paid_later_amount: null, kept_amount: 400 }, { deposit: 40000, rest: 0, later: 0 }]);
  // All of it: nothing moves.
  expect(after(600, 900)).toEqual([{ paid_amount: 900, kept_amount: 900 }, { deposit: 50000, rest: 0, later: 40000 }]);
  expect(paidGap({ fee: 0, paymentStatus: 'paid', paidAmount: 0 })).toBeNull();
});
