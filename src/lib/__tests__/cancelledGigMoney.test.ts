/**
 * Follow-up of block 7: a client pays a deposit, the gig is cancelled and the
 * band keeps the deposit. That money came in, but Analytics' "Money in", the
 * income export and Past events' "Received" all dropped it with the gig. One
 * rule now, for the three: money counts on the day it moved, for booked gigs
 * and for gigs cancelled later. A cancelled gig is still not booked, and never
 * "to collect".
 */
import { describe, expect, it } from 'vitest';
import { clientPayments, moneyOverview, parseOverviewRows, receivedInYear } from '@/lib/moneyOverview';
import { moneyFlow } from '@/lib/moneyFlow';
import { incomeCsv, payoutsCsv, yearEndPack, type ExportLabels } from '@/lib/moneyExports';
import { pastYearMoney } from '@/lib/pastPayment';

const gig = (over: Record<string, unknown>) => ({
  title: 'Gig', event_date: '2026-10-10', status: 'confirmed', event_type: 'wedding', venue: null, currency: 'USD', fee: 2000,
  deposit_amount: null, deposit_paid: false, deposit_received_amount: null, deposit_paid_on: null, payment_status: 'pending', paid_on: null,
  quote_id: null, client_name: null, balance: null, ...over,
});
const rows = parseOverviewRows({
  gigs: [
    gig({ id: 'played', status: 'completed', payment_status: 'paid', paid_on: '2026-10-12' }),
    // Deposit in on May 3, cancelled later: the band kept it.
    gig({ id: 'kept', title: 'Hoboken wedding', status: 'cancelled', event_date: '2026-11-14', deposit_amount: 600, deposit_paid: true, deposit_received_amount: 650, deposit_paid_on: '2026-05-03', payment_status: 'partial' }),
    // Its fee was put to 0 when it was cancelled.
    gig({ id: 'zeroed', status: 'cancelled', event_date: '2026-11-20', fee: 0, deposit_amount: 300, deposit_paid: true, deposit_paid_on: '2026-06-01', payment_status: 'partial' }),
    // Cancelled with nothing paid.
    gig({ id: 'nothing', status: 'cancelled', deposit_amount: 500 }),
    // Next year's gig, its deposit in this year; and this year's, its deposit in last year.
    gig({ id: 'next', event_date: '2027-02-06', deposit_amount: 400, deposit_paid: true, deposit_paid_on: '2026-12-01', payment_status: 'partial' }),
    gig({ id: 'before', status: 'cancelled', event_date: '2026-01-10', deposit_amount: 250, deposit_paid: true, deposit_paid_on: '2025-12-20', payment_status: 'partial' }),
    gig({ id: 'euro', status: 'cancelled', currency: 'EUR', deposit_amount: 200, deposit_paid: true, deposit_paid_on: '2026-07-01', payment_status: 'partial' }),
    // Never a gig: an abandoned quote date.
    gig({ id: 'quote', status: 'cancelled', event_type: 'quote', deposit_amount: 900, deposit_paid: true, deposit_paid_on: '2026-07-02' }),
    gig({ id: 'hold', status: 'tentative', deposit_amount: 900, deposit_paid: true, deposit_paid_on: '2026-07-02' }),
  ],
  payouts: [
    { event_id: 'kept', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 120, paid_at: '2026-05-10T10:00:00Z', paid_on: '2026-05-10', paid_method: 'cash' },
    { event_id: 'kept', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 120, paid_at: null, paid_on: null, paid_method: null },
  ],
  deputies: [],
  expenses: [],
});
const labels = new Proxy({ methods: {} } as Record<string, unknown>, { get: (o, k) => o[k as string] ?? String(k) }) as unknown as ExportLabels;

describe('money of a cancelled gig', () => {
  const o = moneyOverview(rows, { year: 2026, today: '2026-12-21', currency: 'USD' });
  const flow = moneyFlow(rows, { year: 2026, currency: 'USD' });
  const month = (m: string) => flow.months[m];

  it('Analytics: the deposit kept is money in on its day, and the payout already made money out', () => {
    expect(month('2026-05')).toMatchObject({ in: 650, out: 120 });
    expect(month('2026-06').in).toBe(300);
    // 2000 + 650 + 300 + 400; the euros, last year's deposit, the quote and the hold are not in it.
    expect(flow.in).toBe(3350);
  });

  it('a cancelled gig is still not booked, and nobody owes it anything', () => {
    // 650 + 300 kept from cancelled gigs are in the profit, on their own; last year's 250 isn't.
    expect(o.totals).toMatchObject({ booked: 2000, collected: 2000, toCollect: 0, musicians: 120, kept: 950, net: 2830 });
    expect(o.gigs.map((g) => g.id)).toEqual(['played']);
    expect(o.owing.map((w) => w.eventId)).toEqual(['next']);
  });

  it('a musician paid for it counts in Money too: the totals, the profit and their own line, as in the year-end pack', () => {
    // Leo got $120 for a gig cancelled later; Marta, never paid for it, is owed nothing.
    expect(o.musicians).toEqual([{ userId: 'leo', name: 'Leo M.', gigs: 0, total: 120, paid: 120, closed: 0, sent: 0, sentOther: 0, due: 0, dueBefore: 0, comingUp: 0, comingAfter: 0, unanswered: 0, other: {} }]);
    expect(moneyOverview(rows, { year: 2025, today: '2026-12-21', currency: 'USD' }).musicians).toEqual([]);
  });

  it('a cancelled gig with nothing paid adds no payment', () => {
    expect(clientPayments(rows).map((p) => p.eventId)).not.toContain('nothing');
  });

  it('the income export lists it and adds up to the same total', () => {
    const file = incomeCsv(rows, 2026, labels, 'USD');
    expect(file).toContain('2026-05-03,2026-11-14,Hoboken wedding,,deposit,650.00,USD');
    expect(file).toContain('total,3350.00,USD');
    expect(file).toContain('total,200.00,EUR');
  });

  it('the payouts export and the year-end pack keep the musician paid for it', () => {
    expect(payoutsCsv(rows, 2026, labels, 'USD')).toContain('120.00');
    const leo = yearEndPack(rows, { year: 2026, us: true, currency: 'USD' }).payees.find((p) => p.id === 'leo');
    expect(leo).toMatchObject({ paid: 120, due: 0, gigs: 0 });
  });

  it('Past events: Received is the same figure, per currency', () => {
    expect(receivedInYear(rows, '2026', 'USD')).toEqual({ USD: 3350, EUR: 200 });
    expect(receivedInYear(rows, '2025', 'USD')).toEqual({ USD: 250 });
    // A band with no currency saved: the gigs' own.
    expect(receivedInYear(rows, '2026', null)).toEqual({ USD: 3350, EUR: 200 });
  });
});

describe('Past events with cancelled gigs', () => {
  const opts = { year: '2026', manages: () => true, ownFee: {}, ownPaid: {}, mainCurrency: 'USD' };
  const kept = { eventId: 'kept', band_id: 'b1', status: 'DRAFT', cancelled: true, date: '2026-11-14', price: '2000', depositPaid: true, depositAmount: 600, depositReceivedAmount: 650, paymentStatus: 'partial' };
  const played = { eventId: 'played', band_id: 'b1', status: 'COMPLETED', date: '2026-10-10', price: '2000', paymentStatus: 'partial', depositPaid: true, depositAmount: 500 };

  it('with the band’s payments known: Received is theirs, what is due still comes from the gigs', () => {
    const m = pastYearMoney([kept, played], { ...opts, clientReceived: { b1: { USD: 3350, EUR: 200 } } });
    expect(m).toEqual({ received: 3350, toCollect: 1500, closed: 0, otherReceived: { EUR: 200 }, otherToCollect: {}, otherClosed: {} });
  });

  it('not known (a failed read, a personal gig): the gig’s year, the deposit kept included, nothing due', () => {
    expect(pastYearMoney([kept, played], opts)).toMatchObject({ received: 1150, toCollect: 1500 });
    expect(pastYearMoney([{ ...kept, band_id: undefined, price: '0' }], opts)).toMatchObject({ received: 650, toCollect: 0 });
  });

  it('a draft that was never a cancelled gig counts for nothing', () => {
    expect(pastYearMoney([{ ...kept, cancelled: undefined }], opts)).toMatchObject({ received: 0, toCollect: 0 });
  });

  it('a member: a cancelled gig is not theirs to collect, as in My money', () => {
    const m = pastYearMoney([kept], { ...opts, manages: () => false, ownFee: { kept: 120 }, ownPaid: { kept: false } });
    expect(m).toMatchObject({ received: 0, toCollect: 0 });
  });
});
