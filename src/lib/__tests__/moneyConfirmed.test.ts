/**
 * M1 (migration 221): in the band's money, paid = confirmed by the member.
 * A payout the band only SENT is not paid yet:  not in
 * the payouts CSV, not in the year-end "paid" nor in the 1099 check. It is
 * shown apart ("sent, not confirmed") until the member taps "Received".
 */
import { describe, expect, it } from 'vitest';
import { isPaidOut, isSentUnconfirmed, moneyOverview, parseOverviewRows, withReceipts } from '@/lib/moneyOverview';
import { moneyFlow } from '@/lib/moneyFlow';
import { payoutsCsv, yearEndCsv, yearEndPack, type ExportLabels } from '@/lib/moneyExports';

const raw = {
  gigs: [
    { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', currency: 'USD', fee: 3000, payment_status: 'paid', paid_on: '2026-07-05' },
    { id: 'wedding', title: 'Hudson Valley Wedding', event_date: '2026-12-06', status: 'completed', event_type: 'wedding', currency: 'USD', fee: 4000, payment_status: 'paid', paid_on: '2026-12-07' },
  ],
  payouts: [
    { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 1300, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle' },
    { event_id: 'fest', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 900, paid_at: '2026-07-08T12:00:00Z', paid_on: '2026-07-08', paid_method: 'cashapp' },
    { event_id: 'wedding', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 800, paid_at: '2026-12-08T10:00:00Z', paid_on: '2026-12-08', paid_method: 'venmo' },
    { event_id: 'wedding', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 1200, paid_at: null },
  ],
  deputies: [],
  expenses: [],
};
const rows = parseOverviewRows(raw);
// Leo confirmed the fest; Marta's fest payout is from before 221 (closed as it was); Leo's wedding payout was only sent.
const receipts = [
  { event_id: 'fest', user_id: 'leo', received_at: '2026-07-06T18:00:00Z' },
  { event_id: 'fest', user_id: 'marta', received_at: '2026-07-08T12:00:00Z' },
];
const confirmed = withReceipts(rows, receipts);

const L: ExportLabels = {
  date: 'Date', gigDate: 'Gig date', gig: 'Gig', client: 'Client', kind: 'Type', amount: 'Amount', currency: 'Currency', note: 'Note',
  deposit: 'Deposit', balance: 'Balance', payment: 'Payment', approx: 'approx', category: 'Category', title: 'Description', distance: 'Distance', unit: 'Unit', rate: 'Rate', irsRate: 'IRS rate',
  paidOn: 'Sent on', musician: 'Musician', method: 'Method', methods: { zelle: 'Zelle', venmo: 'Venmo', cashapp: 'Cash App' },
  name: 'Name', type: 'Type', member: 'Musician', deputy: 'Sub', gigs: 'Gigs', paidInYear: 'Received by musicians in {year}', stillToPay: 'Still owed', unconfirmed: 'Sent, not received yet', closed: 'Closed by the admin', agreed: 'Agreed', noFee: 'No fee set',
  w9: 'W-9 on file', reaches1099: 'At or over the 1099-NEC threshold', yes: 'Yes', no: 'No', total: 'Total',
  threshold: 'threshold {year}: {amount}', notAdvice: 'not tax advice', unknown: 'Unknown musician', untitled: 'Untitled',
};
const lines = (s: string) => s.replace(/^﻿/, '').split('\r\n');

describe('receipts on the overview rows', () => {
  it('a payout with a receipt is paid; marked but without one it is sent; unmarked it is due', () => {
    const of = (ev: string, u: string) => confirmed.payouts.find((p) => p.eventId === ev && p.userId === u)!;
    expect([isPaidOut(of('fest', 'leo')), isSentUnconfirmed(of('fest', 'leo'))]).toEqual([true, false]);
    expect([isPaidOut(of('wedding', 'leo')), isSentUnconfirmed(of('wedding', 'leo'))]).toEqual([false, true]);
    expect([isPaidOut(of('wedding', 'marta')), isSentUnconfirmed(of('wedding', 'marta'))]).toEqual([false, false]);
  });
  it('a database before 221 (no receipts at all): every marked payout is paid, as it was', () => {
    const old = withReceipts(rows, null);
    expect(old).toBe(rows);
    expect(old.payouts.filter(isPaidOut)).toHaveLength(3);
    expect(old.payouts.filter(isSentUnconfirmed)).toHaveLength(0);
  });
  it('a receipt for a payout that is no longer marked counts for nothing', () => {
    const odd = withReceipts(rows, [{ event_id: 'wedding', user_id: 'marta', received_at: '2026-12-09T10:00:00Z' }]);
    expect(isPaidOut(odd.payouts.find((p) => p.eventId === 'wedding' && p.userId === 'marta')!)).toBe(false);
  });
});

describe('the year-end pack: paid = confirmed', () => {
  const pack = yearEndPack(confirmed, { year: 2026, us: true });
  const leo = pack.payees.find((p) => p.id === 'leo')!;
  const marta = pack.payees.find((p) => p.id === 'marta')!;

  it('what was only sent is not paid, and is shown apart', () => {
    expect(leo).toMatchObject({ paid: 1300, unconfirmed: 800, due: 0 });
    expect(marta).toMatchObject({ paid: 900, unconfirmed: 0, due: 1200 });
    expect(pack.totals).toMatchObject({ paid: 2200, unconfirmed: 800, due: 1200 });
  });
  it('the 1099 check counts confirmed money only', () => {
    // Leo: 1,300 confirmed + 800 sent = 2,100, over the 2026 threshold of 2,000 only if the 800 counted.
    expect(leo.reaches1099).toBe(false);
    const after = yearEndPack(withReceipts(rows, [...receipts, { event_id: 'wedding', user_id: 'leo', received_at: '2026-12-09T09:00:00Z' }]), { year: 2026, us: true });
    expect(after.payees.find((p) => p.id === 'leo')).toMatchObject({ paid: 2100, unconfirmed: 0, reaches1099: true });
  });
  it('the CSV has a "Sent, not received yet" column only while something is waiting', () => {
    const waiting = lines(yearEndCsv(pack, L, 'USD'));
    expect(waiting[0]).toBe('Name,Type,Gigs,Received by musicians in 2026,Still owed,"Sent, not received yet",Agreed,Currency,W-9 on file,At or over the 1099-NEC threshold');
    expect(waiting[1]).toBe('Leo M.,Musician,2,1300.00,0.00,800.00,,USD,No,No');
    expect(waiting.find((l) => l.startsWith('Total'))).toBe('Total,,,2200.00,1200.00,800.00,0.00,USD,,');
    const all = yearEndPack(withReceipts(rows, null), { year: 2026, us: false });
    expect(lines(yearEndCsv(all, L, 'USD'))[0]).toBe('Name,Type,Gigs,Received by musicians in 2026,Still owed,Agreed,Currency');
  });
});

// Dec 26: "Received" adds up only what the musician confirmed; what an admin closed is said apart.
describe('a payout an admin closed', () => {
  const shut = withReceipts(rows, [receipts[0], { ...receipts[1], by_admin: true }, { event_id: 'wedding', user_id: 'leo', received_at: '2027-01-09T09:00:00Z', by_admin: true }]);
  it('is never received, and nothing is owed for it: the year per musician', () => {
    const o = moneyOverview(shut, { year: 2026, today: '2026-12-10' });
    expect(o.musicians.find((m) => m.userId === 'leo')).toMatchObject({ total: 2100, paid: 1300, closed: 800, sent: 0, due: 0 });
    expect(o.musicians.find((m) => m.userId === 'marta')).toMatchObject({ paid: 0, closed: 900, due: 1200 });
    // It went out of the band's money all the same.
    expect(moneyFlow(shut, { year: 2026 })).toMatchObject({ out: 3000, sent: 0 });
  });
  it('the year-end pack and its CSV say it apart, and the 1099 check still counts it', () => {
    const pack = yearEndPack(shut, { year: 2026, us: true });
    expect(pack.payees.find((p) => p.id === 'leo')).toMatchObject({ paid: 1300, closed: 800, due: 0, reaches1099: true });
    expect(pack.payees.find((p) => p.id === 'marta')).toMatchObject({ paid: 0, closed: 900, due: 1200 });
    expect(pack.totals).toMatchObject({ paid: 1300, closed: 1700, unconfirmed: 0 });
    const out = lines(yearEndCsv(pack, L, 'USD'));
    expect(out[0]).toBe('Name,Type,Gigs,Received by musicians in 2026,Still owed,Closed by the admin,Agreed,Currency,W-9 on file,At or over the 1099-NEC threshold');
    expect(out[1]).toBe('Leo M.,Musician,2,1300.00,0.00,800.00,,USD,No,Yes');
    expect(out.find((l) => l.startsWith('Total'))).toBe('Total,,,1300.00,1200.00,1700.00,0.00,USD,,');
  });
});

describe('payouts CSV and the overview', () => {
  it('the payouts CSV lists confirmed payouts only', () => {
    const out = lines(payoutsCsv(confirmed, 2026, L));
    expect(out.slice(1, -2)).toEqual([
      '2026-07-06,Leo M.,Summer Fest Opening,2026-07-04,1300.00,USD,Zelle',
      '2026-07-08,Marta C.,Summer Fest Opening,2026-07-04,900.00,USD,Cash App',
    ]);
    expect(out[out.length - 2]).toBe(',,,Total,2200.00,USD,');
  });
  it('a musician’s year: paid is what they confirmed, what was sent is apart, and nothing sent is still to pay', () => {
    const o = moneyOverview(confirmed, { year: 2026, today: '2026-12-10' });
    expect(o.musicians.find((m) => m.userId === 'leo')).toMatchObject({ total: 2100, paid: 1300, sent: 800, due: 0 });
    // Money out (hub, Dec 22): the 800 sent to Leo in December is money that went out, said apart until he confirms.
    const flow = moneyFlow(confirmed, { year: 2026 });
    expect(flow.months['2026-12'].out).toBe(800);
    expect(flow.months['2026-07'].out).toBe(2200);
    expect(flow).toMatchObject({ out: 3000, sent: 800 });
  });
});
