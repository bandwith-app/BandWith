/**
 * Plan F6, risk 6.3: every number of the money overview comes from this one
 * module, to the cent, and matches what the gig cards show (band fund =
 * fee − musicians − expenses, gigBandFund). Golden numbers below: change
 * them only when the rule changes.
 */
import { describe, expect, it } from 'vitest';
import { yearParts, clientPayments, limitOverviewRows, moneyOverview, parseOverviewRows, type OverviewRows, joinOverviewRows, OVERVIEW_SPANS } from '@/lib/moneyOverview';
import { moneyFlow } from '@/lib/moneyFlow';
import { gigBandFund } from '@/lib/gigExpenses';

const raw = {
  gigs: [
    // Paid in full, no deposit, paid before 212 (no payment day).
    { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', venue: 'Riverside Bandshell', currency: 'USD', fee: 1500, deposit_amount: null, deposit_paid: false, deposit_received_amount: null, deposit_paid_on: null, payment_status: 'paid', paid_on: null, quote_id: null, client_name: 'City Parks', balance: null },
    // Deposit in, balance asked and late.
    { id: 'wedding', title: 'Hudson Valley Wedding', event_date: '2026-11-21', status: 'confirmed', event_type: 'wedding', venue: 'Glenwood Manor', currency: 'USD', fee: 3600.1, deposit_amount: 960, deposit_paid: true, deposit_received_amount: 960.05, deposit_paid_on: '2026-10-05', payment_status: 'partial', paid_on: null, quote_id: 'q-wedding', client_name: 'Emma Parker', balance: { amount: 2640.05, due_date: '2026-11-21', invoice: { year: 2026, seq: 14, issuedOn: '2026-11-10' }, sent_at: '2026-11-10T10:00:00Z', paid_at: null } },
    // Coming up, nothing received, nothing asked.
    { id: 'gala', title: 'Year-end gala', event_date: '2026-12-19', status: 'confirmed', event_type: 'corporate', venue: 'Liberty Hall', currency: 'USD', fee: 4700, deposit_amount: 1410, deposit_paid: false, deposit_received_amount: null, deposit_paid_on: null, payment_status: 'pending', paid_on: null, quote_id: 'q-gala', client_name: 'Northwind Conferences', balance: null },
    // Paid in two parts, both dated.
    { id: 'montauk', title: 'Private party (Montauk)', event_date: '2026-09-12', status: 'completed', event_type: 'private', venue: 'Dune House', currency: 'USD', fee: 2200, deposit_amount: 500, deposit_paid: true, deposit_received_amount: null, deposit_paid_on: '2026-08-01', payment_status: 'paid', paid_on: '2026-09-14', quote_id: null, client_name: 'Alex Rivera', balance: null },
    // Not booked: never in the numbers.
    { id: 'cancelled', title: 'Cancelled party', event_date: '2026-09-09', status: 'cancelled', event_type: 'private', venue: null, currency: 'USD', fee: 900, deposit_amount: null, deposit_paid: false, deposit_received_amount: null, deposit_paid_on: null, payment_status: 'pending', paid_on: null, quote_id: null, client_name: null, balance: null },
    { id: 'tentative', title: 'Jazz Club Night', event_date: '2026-12-28', status: 'tentative', event_type: 'club', venue: null, currency: 'USD', fee: 600, deposit_amount: null, deposit_paid: false, deposit_received_amount: null, deposit_paid_on: null, payment_status: 'pending', paid_on: null, quote_id: null, client_name: null, balance: null },
    // Last year's gig, in the rows because its musician was paid this year.
    { id: 'old', title: 'Last year club night', event_date: '2025-10-10', status: 'completed', event_type: 'club', venue: null, currency: 'USD', fee: 800, deposit_amount: null, deposit_paid: false, deposit_received_amount: null, deposit_paid_on: null, payment_status: 'paid', paid_on: null, quote_id: null, client_name: null, balance: null },
  ],
  payouts: [
    { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle' },
    { event_id: 'fest', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 200.1, paid_at: '2026-07-08T12:00:00Z', paid_on: '2026-07-08', paid_method: 'cash' },
    { event_id: 'fest', user_id: 'jonah', name: 'Jonah R.', status: 'declined', fee: 200, paid_at: null, paid_on: null, paid_method: null },
    { event_id: 'wedding', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: null, paid_on: null, paid_method: null },
    { event_id: 'wedding', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 250.2, paid_at: null, paid_on: null, paid_method: null },
    { event_id: 'wedding', user_id: 'jonah', name: 'Jonah R.', status: 'pending', fee: 250, paid_at: null, paid_on: null, paid_method: null },
    { event_id: 'montauk', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: '2026-09-15T10:00:00Z', paid_on: '2026-09-15', paid_method: 'venmo' },
    { event_id: 'cancelled', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 111, paid_at: null, paid_on: null, paid_method: null },
    { event_id: 'old', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 150, paid_at: '2026-01-05T10:00:00Z', paid_on: '2026-01-05', paid_method: 'cash' },
  ],
  deputies: [{ event_id: 'wedding', deputy_id: 'd1', name: 'Dana Ruiz', fee: 220 }],
  expenses: [
    { id: 'e1', event_id: 'fest', date: '2026-07-04', title: 'Mileage', category: 'TRAVEL', amount: 91.2, distance: 120, distance_unit: 'mi', distance_rate: 0.76 },
    { id: 'e2', event_id: 'montauk', date: '2026-09-11', title: 'Van rental', category: 'RENTAL', amount: 180, distance: null, distance_unit: null, distance_rate: null },
    { id: 'e3', event_id: null, date: '2026-11-12', title: 'Rehearsal room', category: 'RENT', amount: 320.33, distance: null, distance_unit: null, distance_rate: null },
    // Tied to a cancelled gig: a band expense on its own date.
    { id: 'e4', event_id: 'cancelled', date: '2026-09-01', title: 'Lost deposit on the PA', category: 'RENTAL', amount: 50, distance: null, distance_unit: null, distance_rate: null },
    // Tied to last year's gig: counts with that gig, not in this year's tiles; its cash went out this year.
    { id: 'e5', event_id: 'old', date: '2026-01-03', title: 'Late parking ticket', category: 'PARKING', amount: 35, distance: null, distance_unit: null, distance_rate: null },
  ],
};
const rows: OverviewRows = parseOverviewRows(raw);
const o = moneyOverview(rows, { year: 2026, today: '2026-12-01' });

describe('money overview: the six numbers (golden)', () => {
  it('Booked: the fees of the gigs booked this year', () => {
    // 1500 + 3600.10 + 4700 + 2200
    expect(o.totals.booked).toBe(12000.1);
    expect(o.gigs.map((g) => g.id)).toEqual(['fest', 'montauk', 'wedding', 'gala']);
  });
  it('Collected and To collect: paid gigs in full, else the deposit received', () => {
    // 1500 + 960.05 + 0 + 2200
    expect(o.totals.collected).toBe(4660.05);
    expect(o.totals.toCollect).toBe(7340.05);
    expect(o.totals.collected + o.totals.toCollect).toBeCloseTo(o.totals.booked, 2);
  });
  it('Musicians: every musician not declined and every booked sub, as on the gig card', () => {
    // fest 500.10 + wedding 800.20 + its sub 220 (audit 12-15 D-15) + montauk 300
    expect(o.totals.musicians).toBe(1820.3);
  });
  it('Expenses: of this year’s gigs, plus band expenses dated this year', () => {
    // 91.20 + 180 + 320.33 + 50 (not the 35 of last year's gig)
    expect(o.totals.expenses).toBe(641.53);
    expect(o.totals.gigExpenses).toBe(271.2);
    expect(o.totals.otherExpenses).toBe(370.33);
  });
  it('Net: booked − musicians − expenses', () => {
    expect(o.totals.net).toBe(9538.27);
  });
  it('every amount is a whole number of cents', () => {
    for (const v of Object.values(o.totals)) expect(Math.round(v * 100) / 100).toBe(v);
  });
});

describe('profit per gig matches the gig card', () => {
  it('each gig: fee − musicians − its expenses, the band fund of the gig card', () => {
    const fest = o.gigs.find((g) => g.id === 'fest')!;
    expect(fest).toMatchObject({ fee: 1500, musicians: 500.1, expenses: 91.2, profit: 908.7, received: 1500, due: 0 });
    expect(fest.profit).toBe(gigBandFund(1500, 500.1, [{ amount: 91.2 }]));
    const wedding = o.gigs.find((g) => g.id === 'wedding')!;
    // The booked sub's 220 is paid out of the fee too (audit 12-15 D-15).
    expect(wedding).toMatchObject({ fee: 3600.1, musicians: 1020.2, expenses: 0, profit: 2579.9, received: 960.05, due: 2640.05 });
    expect(wedding.profit).toBe(gigBandFund(3600.1, 800.2 + 220, []));
  });
  it('the gigs add up to the tiles (band expenses apart)', () => {
    const sum = (k: 'fee' | 'musicians' | 'expenses' | 'profit' | 'received' | 'due') => Math.round(o.gigs.reduce((n, g) => n + g[k] * 100, 0)) / 100;
    expect(sum('fee')).toBe(o.totals.booked);
    expect(sum('musicians')).toBe(o.totals.musicians);
    expect(sum('expenses')).toBe(o.totals.gigExpenses);
    expect(sum('received')).toBe(o.totals.collected);
    expect(sum('due')).toBe(o.totals.toCollect);
    expect(Math.round((sum('profit') - o.totals.otherExpenses) * 100) / 100).toBe(o.totals.net);
  });
});

describe('clients who owe', () => {
  it('lists gigs with money still due, the longest waiting first, those not due yet after', () => {
    expect(o.owing.map((c) => c.eventId)).toEqual(['wedding', 'gala']);
    expect(o.owing[0]).toMatchObject({ client: 'Emma Parker', title: 'Hudson Valley Wedding', due: 2640.05, dueDate: '2026-11-21', late: true, daysLate: 10, asked: true, quoteId: 'q-wedding' });
    expect(o.owing[0].invoice).toEqual({ year: 2026, seq: 14, issuedOn: '2026-11-10' });
    expect(o.owing[1]).toMatchObject({ client: 'Northwind Conferences', due: 4700, dueDate: null, state: 'notYet', late: false, daysLate: 0, asked: false, quoteId: 'q-gala' });
  });
  it('due today is not late yet; the day after it is', () => {
    expect(moneyOverview(rows, { year: 2026, today: '2026-11-21' }).owing.find((c) => c.eventId === 'wedding')!.late).toBe(false);
    expect(moneyOverview(rows, { year: 2026, today: '2026-11-22' }).owing.find((c) => c.eventId === 'wedding')).toMatchObject({ late: true, daysLate: 1 });
  });
  // Dec 26: a bar gig read "1 day late" the morning after, and nobody had ever asked for the money.
  it('never asked: still to collect once the gig has passed, never late', () => {
    const owed = (today: string) => moneyOverview(rows, { year: 2026, today }).owing.find((c) => c.eventId === 'gala');
    expect(owed('2026-12-19')).toMatchObject({ state: 'notYet', late: false });
    expect(owed('2026-12-20')).toMatchObject({ state: 'collect', late: false, daysLate: 0, dueDate: null, since: '2026-12-19' });
  });
  it('asked with no due date: still to collect; a due date not sent does not count', () => {
    const asked = (balance: Partial<NonNullable<(typeof rows.gigs)[number]['balance']>>) =>
      moneyOverview({ ...rows, gigs: rows.gigs.map((g) => (g.id === 'gala' ? { ...g, balance: { amount: 4700, dueDate: null, invoice: null, sentAt: '2026-12-20T10:00:00Z', paidAt: null, ...balance } } : g)) }, { year: 2026, today: '2027-01-10' }).owing.find((c) => c.eventId === 'gala');
    expect(asked({})).toMatchObject({ state: 'collect', asked: true, late: false });
    expect(asked({ dueDate: '2026-12-22', sentAt: null })).toMatchObject({ state: 'collect', dueDate: null, late: false });
    expect(asked({ dueDate: '2027-01-20' })).toMatchObject({ state: 'notYet', dueDate: '2027-01-20' });
  });
  it('the longest waiting leads, late or not', () => {
    const gala = { ...rows.gigs.find((g) => g.id === 'gala')!, date: '2026-11-02' };
    const o2 = moneyOverview({ ...rows, gigs: [...rows.gigs.filter((g) => g.id !== 'gala'), gala] }, { year: 2026, today: '2026-12-01' });
    expect(o2.owing.map((c) => [c.eventId, c.state])).toEqual([['gala', 'collect'], ['wedding', 'late']]);
  });
});

describe('month chart on cash basis (by payment date)', () => {
  const flow = moneyFlow(rows, { year: 2026 });
  const month = (m: string) => flow.months[m];
  it('money in lands on the day it was recorded, not on the gig date', () => {
    // Montauk: 500 deposit on Aug 1, the other 1700 on Sep 14.
    expect(month('2026-08').in).toBe(500);
    expect(month('2026-09').in).toBe(1700);
    // Wedding deposit on Oct 5 (the amount recorded, 960.05), gig in November.
    expect(month('2026-10').in).toBe(960.05);
    expect(month('2026-11').in).toBe(0);
  });
  it('a payment recorded before payment days existed falls on the gig date', () => {
    expect(month('2026-07').in).toBe(1500);
    expect(clientPayments(rows).find((p) => p.eventId === 'fest')).toMatchObject({ date: '2026-07-04', approx: true, kind: 'payment', amount: 1500 });
  });
  it('money out: payouts on the day they were paid, expenses on their date', () => {
    // January: the 150 paid for last year's gig + its 35 parking ticket.
    expect(month('2026-01')).toMatchObject({ in: 0, out: 185 });
    // July: 300 + 200.10 payouts + 91.20 mileage.
    expect(month('2026-07')).toMatchObject({ out: 591.3 });
    // September: 300 payout + 180 van + 50 lost deposit.
    expect(month('2026-09')).toMatchObject({ out: 530 });
    expect(month('2026-11').out).toBe(320.33);
  });
  it('cash in of the year is what was collected for gigs paid in it', () => {
    expect(flow).toMatchObject({ in: 4660.05, out: 1626.63, left: 3033.42, sent: 0 });
  });
});

describe('cash by month across years, and the plan window', () => {
  it('every month with money, whatever the year', () => {
    const by = moneyFlow(rows, { year: 2026 }).months;
    // Last year's club night: paid before payment days, so on its own date.
    expect(by['2025-10']).toEqual({ in: 800, out: 0, approx: true });
    expect(by['2026-07']).toEqual({ in: 1500, out: 591.3, approx: true });
    expect(by['2026-08']).toEqual({ in: 500, out: 0, approx: false });
    expect(by['2026-02']).toBeUndefined();
  });
  it('a plan window keeps only the gigs and expenses from its first day on', () => {
    const cut = limitOverviewRows(rows, '2026-09-10');
    expect(cut.gigs.map((g) => g.id)).toEqual(['wedding', 'gala', 'montauk', 'tentative']);
    expect(cut.expenses.map((e) => e.id)).toEqual(['e2', 'e3']);
    expect(cut.payouts.every((p) => ['wedding', 'gala', 'montauk', 'tentative'].includes(p.eventId))).toBe(true);
    const r = moneyOverview(cut, { year: 2026, today: '2026-12-01' });
    expect(r.totals.booked).toBe(10500.1);
    expect(limitOverviewRows(rows, null)).toBe(rows);
  });
});

describe('musicians’ year totals', () => {
  it('per musician: gigs, total, paid and still due, adding up to the Musicians tile', () => {
    expect(o.musicians.map((m) => m.name)).toEqual(['Leo M.', 'Marta C.', 'Jonah R.']);
    expect(o.musicians[0]).toMatchObject({ userId: 'leo', gigs: 3, total: 900, paid: 600, due: 300 });
    expect(o.musicians[1]).toMatchObject({ userId: 'marta', gigs: 2, total: 450.3, paid: 200.1, due: 250.2 });
    expect(o.musicians[2]).toMatchObject({ userId: 'jonah', gigs: 1, total: 250, paid: 0, due: 0, comingUp: 0, unanswered: 250 });
    // The members, plus the booked subs (paid outside the app, so not in this list): the Musicians tile.
    const subs = rows.deputies.reduce((n, d) => n + d.fee * 100, 0);
    expect(Math.round(o.musicians.reduce((n, m) => n + m.total * 100, 0) + subs) / 100).toBe(o.totals.musicians);
  });
});

// F2, F14 (the walk, Dec 27): under Musicians "still owed $600" counted tonight's gig, while "Owed to you" said
// $300; and with the new year December's unpaid gigs were gone from both.
describe('still owed, over New Year', () => {
  const g = (id: string, event_date: string) => ({ id, title: id, event_date, status: 'confirmed', event_type: 'gig', fee: 1000 });
  const p = (event_id: string, fee: number, over = {}) => ({ event_id, user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee, paid_at: null, paid_on: null, paid_method: null, ...over });
  const all = parseOverviewRows({
    gigs: [g('uptown', '2026-12-22'), g('rooftop', '2026-12-28'), g('wedding', '2027-01-02'), g('june', '2027-06-12')],
    payouts: [p('uptown', 300), p('rooftop', 300), p('wedding', 250), p('june', 50), { ...p('uptown', 99), user_id: 'ava', status: 'pending' }],
    deputies: [], expenses: [],
  });
  const leo = (today: string) => moneyOverview(all, { year: Number(today.slice(0, 4)), today }).musicians.find((m) => m.userId === 'leo');
  it.each([
    ['2026-12-28', { total: 600, due: 300, dueBefore: 0, comingUp: 600 }],
    ['2026-12-31', { total: 600, due: 600, dueBefore: 0, comingUp: 300 }],
    ['2027-01-01', { total: 300, due: 600, dueBefore: 600, comingUp: 300 }],
    ['2027-01-10', { total: 300, due: 850, dueBefore: 600, comingUp: 50 }],
  ])('on %s', (today, want) => expect(leo(today)).toMatchObject(want));
  // Walk 9, G2: "2026 · $750" over "received $250 · still owed $250 · $500 coming up": next year's gigs were in it.
  it.each(['2026-12-28', '2026-12-31', '2027-01-01', '2027-01-10', '2027-06-30'])('on %s the parts of the year add up to its total, and the band’s tiles to theirs', (today) => {
    const year = moneyOverview(all, { year: Number(today.slice(0, 4)), today });
    for (const m of year.musicians) {
      const y = yearParts(m);
      expect(m.paid + m.closed + y.sent + y.due + y.comingUp + m.unanswered).toBeCloseTo(m.total, 2);
    }
    expect(year.musicians.reduce((n, m) => n + m.total, 0)).toBeCloseTo(year.totals.musicians, 2);
    expect(year.totals.collected + year.totals.toCollect).toBeCloseTo(year.totals.booked, 2);
    expect(year.totals.booked - year.totals.musicians - year.totals.expenses).toBeCloseTo(year.totals.net, 2);
  });
  it.each([
    ['2026-12-28', { sent: 0, due: 300, comingUp: 300 }, { dueBefore: 0, comingAfter: 300 }],
    ['2027-01-01', { sent: 0, due: 0, comingUp: 300 }, { dueBefore: 600, comingAfter: 0 }],
    ['2027-01-10', { sent: 0, due: 250, comingUp: 50 }, { dueBefore: 600, comingAfter: 0 }],
  ])('on %s what is outside the year is on its own', (today, parts, outside) => {
    expect(yearParts(leo(today)!)).toEqual(parts);
    expect(leo(today)).toMatchObject(outside);
  });
  it('sent in December and not confirmed: in January it is of the year before', () => {
    const sent = parseOverviewRows({ gigs: [g('uptown', '2026-12-22'), g('wedding', '2027-01-20')], payouts: [p('uptown', 300, { paid_at: '2026-12-30T10:00:00Z', paid_on: '2026-12-30', received_at: null }), p('wedding', 250)], deputies: [], expenses: [] });
    const m = (today: string) => moneyOverview(sent, { year: Number(today.slice(0, 4)), today }).musicians[0];
    const whole = m('2026-12-31').sent;
    expect(m('2026-12-31').sentOther).toBe(0);
    expect(m('2027-01-10')).toMatchObject({ total: 250, sent: whole, sentOther: whole });
  });
  it('nobody is owed for a gig they never said yes to', () => expect(moneyOverview(all, { year: 2026, today: '2026-12-31' }).musicians.find((m) => m.userId === 'ava')).toMatchObject({ due: 0, comingUp: 0 }));
  it('someone with only last year’s debt is still in the list', () => {
    const past = { ...all, gigs: all.gigs.filter((x) => x.date < '2027') };
    expect(moneyOverview(past, { year: 2027, today: '2027-01-10' }).musicians).toMatchObject([{ userId: 'leo', gigs: 0, total: 0, due: 600, dueBefore: 600 }]);
  });
  it('the reads cover the years before and ahead, without a day missing, three years at most each', () => {
    const { main, others } = OVERVIEW_SPANS(2027);
    expect([others[0], main, others[1]]).toEqual([['2022-01-01', '2024-12-31'], ['2025-01-01', '2027-12-31'], ['2028-01-01', '2030-12-31']]);
    for (const [a, b] of [main, ...others]) expect((Date.parse(b) - Date.parse(a)) / 86_400_000).toBeLessThanOrEqual(1100);
    expect(joinOverviewRows([all, all]).gigs).toHaveLength(4);
    expect(joinOverviewRows([all, all]).payouts).toHaveLength(5);
  });
});

describe('edges', () => {
  it('no rows: zeros everywhere', () => {
    const empty = moneyOverview(parseOverviewRows(null), { year: 2026, today: '2026-12-01' });
    expect(empty.totals).toEqual({ booked: 0, collected: 0, toCollect: 0, musicians: 0, expenses: 0, gigExpenses: 0, otherExpenses: 0, kept: 0, net: 0 });
    expect(moneyFlow(parseOverviewRows(null), { year: 2026 })).toMatchObject({ in: 0, out: 0, left: 0, sent: 0, others: [], once: {}, check: [] });
    expect(empty.gigs).toEqual([]);
    expect(empty.owing).toEqual([]);
  });
  it('a deposit bigger than the fee never collects more than the fee', () => {
    const one = parseOverviewRows({ gigs: [{ ...raw.gigs[1], fee: 500, deposit_received_amount: 960 }], payouts: [], deputies: [], expenses: [] });
    const r = moneyOverview(one, { year: 2026, today: '2026-12-01' });
    expect(r.totals).toMatchObject({ booked: 500, collected: 500, toCollect: 0 });
  });
  it('a loss shows as a negative net', () => {
    const one = parseOverviewRows({ gigs: [{ ...raw.gigs[0], fee: 100 }], payouts: raw.payouts.filter((p) => p.event_id === 'fest'), deputies: [], expenses: [] });
    expect(moneyOverview(one, { year: 2026, today: '2026-12-01' }).totals.net).toBe(-400.1);
  });
  it('reads numbers sent as text (numeric columns) and ignores junk', () => {
    const r = parseOverviewRows({ gigs: [{ id: 'x', title: 'X', event_date: '2026-05-05', status: 'CONFIRMED', event_type: 'Club', fee: '1200.50', payment_status: 'PAID' }, { nope: true }, null], payouts: 'no', expenses: [{ id: 'e', date: '2026-05-05', amount: '10.10' }] });
    expect(r.gigs).toHaveLength(1);
    expect(r.gigs[0]).toMatchObject({ fee: 1200.5, status: 'confirmed', type: 'club', paymentStatus: 'paid' });
    expect(r.expenses[0].amount).toBe(10.1);
    expect(r.payouts).toEqual([]);
  });
});

// Dec 26: a fee never entered is 0 in the data: a gig is not a loss for that.
describe('a gig whose fee was never entered', () => {
  const none = { ...rows.gigs.find((g) => g.id === 'gala')!, id: 'bar', fee: 0, balance: null };
  const pay = { ...rows.payouts[0], eventId: 'bar', fee: 200, status: 'confirmed' };
  const got = moneyOverview({ ...rows, gigs: [...rows.gigs, none, { ...none, id: 'talk', paymentStatus: 'tbd' }], payouts: [...rows.payouts, pay] }, { year: 2026, today: '2026-12-01' });
  it('its line says there is no fee; what its musicians get still counts', () => {
    expect(got.gigs.find((g) => g.id === 'bar')).toMatchObject({ feeState: 'none', musicians: 200 });
    expect(got.gigs.find((g) => g.id === 'talk')!.feeState).toBe('tbd');
    expect(got.gigs.find((g) => g.id === 'fest')!.feeState).toBe('set');
    expect(got.totals.musicians).toBe(o.totals.musicians + 200);
  });
  it('the year says how many are missing, and nobody owes for them', () => {
    expect(got.noFee).toBe(2);
    expect(o.noFee).toBe(0);
    expect(got.owing.some((c) => c.eventId === 'bar')).toBe(false);
  });
});
