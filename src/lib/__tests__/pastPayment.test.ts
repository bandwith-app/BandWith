import { describe, it, expect } from 'vitest';
import { moneyFlow } from '../moneyFlow';
import { clientPayments, moneyOverview, parseOverviewRows, receivedInYear } from '../moneyOverview';
import { cameInSoFar } from '../paidAmount';
import { pastPayKinds, pastPayState, pastYearMoney } from '../pastPayment';

describe('past events: payment state', () => {
  const gig = (eventId: string, paymentStatus?: string) => ({ eventId, status: 'CONFIRMED', paymentStatus });

  it('admins see the client payment', () => {
    expect(pastPayState(gig('a', 'paid'), true, {})).toEqual({ kind: 'client', paid: true });
    expect(pastPayState({ ...gig('a'), price: '500' }, true, {})).toEqual({ kind: 'client', paid: false });
    // No fee: nobody owes for it.
    expect(pastPayState({ ...gig('a'), price: '0' }, true, {})).toBeNull();
    expect(pastPayState(gig('a'), true, {})).toBeNull();
  });

  it('members see their own payout, never the client payment', () => {
    expect(pastPayState(gig('a', 'paid'), false, { a: false })).toEqual({ kind: 'own', paid: false });
    expect(pastPayState(gig('a'), false, { a: true })).toEqual({ kind: 'own', paid: true });
    // Unknown payout: nothing shown (not "Overdue").
    expect(pastPayState(gig('a'), false, {})).toBeNull();
  });

  it('rehearsals and quotes carry no payment state', () => {
    expect(pastPayState({ eventId: 'r', status: 'REHEARSAL' }, true, {})).toBeNull();
    expect(pastPayState({ eventId: 'q', status: 'QUOTE' }, false, { q: true })).toBeNull();
  });

  it('names the filter by what the list shows', () => {
    expect(pastPayKinds([null, null])).toBeNull();
    expect(pastPayKinds([{ kind: 'client', paid: true }, null])).toBe('client');
    expect(pastPayKinds([{ kind: 'own', paid: false }])).toBe('own');
    expect(pastPayKinds([{ kind: 'own', paid: false }, { kind: 'client', paid: true }])).toBe('mixed');
  });

  // $500 typed as "Other payments" with the balance: Money and the quote count it, and so does the archive.
  it('what a client paid besides the deposit is not still to collect', () => {
    const past = (over = {}) => ({ eventId: 'g', status: 'COMPLETED', date: '2026-11-14', price: '4700', depositPaid: true, depositAmount: 1410, otherReceivedAmount: 500, ...over });
    const of = (over = {}) => pastYearMoney([past(over)], { year: '2026', manages: () => true, ownFee: {}, ownPaid: {}, mainCurrency: 'USD' }).toCollect;
    expect([of(), of({ depositPaid: false }), of({ paymentStatus: 'paid' }), of({ otherReceivedAmount: null })]).toEqual([2790, 4200, 0, 3290]);
  });

  it('and it is received, in Past events, in Money and on the gig: one sum', () => {
    const rows = parseOverviewRows({
      gigs: [{ id: 'g', title: 'Patel wedding', event_date: '2027-01-14', status: 'confirmed', event_type: 'gig', currency: 'USD', fee: 4700, deposit_paid: true, deposit_amount: 1410, deposit_received_amount: 1410, deposit_paid_on: '2026-11-02', payment_status: 'partial', balance: { amount: 2790, other: 500, other_on: '2026-12-20', currency: 'USD', sent_at: '2026-12-20T15:00:00Z' } }],
      payouts: [], deputies: [], expenses: [],
    });
    expect(clientPayments(rows).map((p) => [p.kind, p.date, p.approx, p.amount])).toEqual([['deposit', '2026-11-02', false, 1410], ['balance', '2026-12-20', false, 500]]);
    expect([receivedInYear(rows, '2026', 'USD'), receivedInYear(rows, '2027', 'USD')]).toEqual([{ USD: 1910 }, {}]);
    expect(moneyFlow(rows, { year: 2026 }).in).toBe(1910);
    const archive = pastYearMoney([{ eventId: 'g', band_id: 'b', status: 'COMPLETED', date: '2027-01-14', price: '4700', depositPaid: true, depositAmount: 1410, otherReceivedAmount: 500 }], { year: '2027', manages: () => true, ownFee: {}, ownPaid: {}, clientReceived: { b: receivedInYear(rows, '2026', 'USD') }, mainCurrency: 'USD' });
    expect([archive.received, archive.toCollect]).toEqual([1910, 2790]);
    const o = moneyOverview(rows, { year: 2027, today: '2026-12-28', currency: 'USD' });
    expect([o.totals.collected, o.totals.toCollect]).toEqual([1910, 2790]);
    expect(cameInSoFar({ fee: 4700, paymentStatus: 'partial', deposit: 1410, other: 500 })).toBe(1910);
    // No day on record: the gig's own, said as such. Marked paid: all of it is one payment more, not two.
    const g = rows.gigs[0];
    expect(clientPayments({ ...rows, gigs: [{ ...g, balance: { ...g.balance!, otherOn: null } }] })[1]).toMatchObject({ date: '2027-01-14', approx: true, amount: 500 });
    expect(clientPayments({ ...rows, gigs: [{ ...g, paymentStatus: 'paid', paidOn: '2027-01-15' }] }).map((p) => p.amount)).toEqual([1410, 3290]);
    // Never over the price; nothing more after a cancelled gig.
    expect(clientPayments({ ...rows, gigs: [{ ...g, fee: 1600 }] }).map((p) => p.amount)).toEqual([1410, 190]);
    expect(clientPayments({ ...rows, gigs: [{ ...g, status: 'cancelled' }] }).map((p) => p.amount)).toEqual([1410]);
  });
});

// Walk 11, L5: with no fee there is nothing to pay, and what did come in still counts.
describe('a gig with a fee of 0', () => {
  const free = { eventId: 'f', status: 'CONFIRMED', price: '0', date: '2026-05-02' };
  const year = (e: Record<string, unknown>) => pastYearMoney([{ ...free, ...e }], { year: '2026', manages: () => true, ownFee: {}, ownPaid: {}, mainCurrency: 'USD' });
  it('no word on it while nothing was marked; "Client paid" once it was', () => {
    expect(pastPayState(free, true, {})).toBeNull();
    expect(pastPayState({ ...free, paymentStatus: 'paid' }, true, {})).toEqual({ kind: 'client', paid: true });
  });
  it('what the client paid counts, marked paid or only its deposit, and nothing is left to collect', () => {
    expect(year({ paymentStatus: 'paid', paidAmount: 300, keptAmount: 300 })).toMatchObject({ received: 300, toCollect: 0 });
    expect(year({ depositPaid: true, depositAmount: 300, keptAmount: 300 })).toMatchObject({ received: 300, toCollect: 0 });
    expect(year({})).toMatchObject({ received: 0, toCollect: 0 });
  });
});
