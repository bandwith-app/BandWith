/**
 * Plan F7 (decision D7): CSV exports by payment date and the year-end pack.
 * The numbers come from the same rows and rules as the money overview
 * (src/lib/moneyOverview.ts); US helpers (W-9 flag, 1099-NEC threshold,
 * IRS mileage rate) read dated tables and are never tax advice.
 */
import { describe, expect, it } from 'vitest';
import {
  amount,
  csv,
  expensesCsv,
  incomeCsv,
  isUsBand,
  nec1099Threshold,
  payeeKey,
  payoutsCsv,
  yearEndCsv,
  yearEndPack,
  type ExportLabels,
} from '@/lib/moneyExports';
import { parseOverviewRows } from '@/lib/moneyOverview';
import { moneyFlow } from '@/lib/moneyFlow';
import { irsMileageRate } from '@/lib/gigExpenses';

const rows = parseOverviewRows({
  gigs: [
    { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', currency: 'USD', fee: 1500, deposit_paid: false, payment_status: 'paid', paid_on: null, client_name: 'City Parks' },
    { id: 'montauk', title: 'Private party, "Montauk"', event_date: '2026-09-12', status: 'completed', event_type: 'private', currency: 'USD', fee: 2200, deposit_amount: 500, deposit_paid: true, deposit_paid_on: '2026-08-01', payment_status: 'paid', paid_on: '2026-09-14', client_name: '=Alex Rivera' },
    { id: 'wedding', title: 'Hudson Valley Wedding', event_date: '2026-12-06', status: 'confirmed', event_type: 'wedding', currency: 'USD', fee: 3600.1, deposit_amount: 960, deposit_paid: true, deposit_received_amount: 960.05, deposit_paid_on: '2026-10-05', payment_status: 'partial', client_name: 'Emma Parker' },
    { id: 'old', title: 'Last year club night', event_date: '2025-10-10', status: 'completed', event_type: 'club', currency: 'USD', fee: 800, payment_status: 'paid' },
    { id: 'next', title: 'Spring Gala', event_date: '2027-03-20', status: 'confirmed', event_type: 'corporate', currency: 'USD', fee: 4700, deposit_amount: 1410, deposit_paid: true, deposit_paid_on: '2026-12-15', payment_status: 'partial', client_name: 'Northwind Conferences' },
  ],
  payouts: [
    { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 1300, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle' },
    { event_id: 'fest', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 200.1, paid_at: '2026-07-08T12:00:00Z', paid_on: '2026-07-08', paid_method: 'cash' },
    { event_id: 'montauk', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 700, paid_at: '2026-09-15T10:00:00Z', paid_on: '2026-09-15', paid_method: 'venmo' },
    { event_id: 'wedding', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: null },
    { event_id: 'wedding', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 250.2, paid_at: null },
    { event_id: 'wedding', user_id: 'jonah', name: 'Jonah R.', status: 'declined', fee: 250, paid_at: null },
    // Last year's gig, paid this year: this year's money.
    { event_id: 'old', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 150, paid_at: '2026-01-05T10:00:00Z', paid_on: '2026-01-05', paid_method: 'cash' },
  ],
  deputies: [
    { event_id: 'wedding', deputy_id: 'd-dana', name: 'Dana Ruiz', fee: 220 },
    { event_id: 'montauk', deputy_id: 'd-dana', name: 'Dana Ruiz', fee: 180.5 },
    { event_id: 'next', deputy_id: 'd-dana', name: 'Dana Ruiz', fee: 999 },
  ],
  expenses: [
    { id: 'e1', event_id: 'fest', date: '2026-07-04', title: 'Mileage', category: 'TRAVEL', amount: 91.2, distance: 120, distance_unit: 'mi', distance_rate: 0.76 },
    { id: 'e2', event_id: 'montauk', date: '2026-09-11', title: 'Van rental', category: 'RENTAL', amount: 180 },
    { id: 'e3', event_id: null, date: '2026-11-12', title: 'Rehearsal room; monthly', category: 'RENT', amount: 320.33 },
    { id: 'e4', event_id: null, date: '2025-03-01', title: 'Old strings', category: 'GEAR', amount: 40 },
  ],
});

const L: ExportLabels = {
  date: 'Date', gigDate: 'Gig date', gig: 'Gig', client: 'Client', kind: 'Type', amount: 'Amount', currency: 'Currency', note: 'Note',
  deposit: 'Deposit', balance: 'Balance', payment: 'Payment', approx: 'Recorded before payment dates: gig date used',
  category: 'Category', title: 'Description', distance: 'Distance', unit: 'Unit', rate: 'Rate', irsRate: 'IRS rate on that date',
  paidOn: 'Sent on', musician: 'Musician', method: 'Method', methods: { zelle: 'Zelle', venmo: 'Venmo', paypal: 'PayPal', cash: 'Cash', check: 'Check', bank: 'Bank transfer' },
  name: 'Name', type: 'Type', member: 'Musician', deputy: 'Sub', gigs: 'Gigs', paidInYear: 'Received by musicians in {year}', stillToPay: 'Still owed', unconfirmed: 'Sent, not received yet', closed: 'Closed by the admin', agreed: 'Agreed (not marked paid)', noFee: 'No fee set',
  w9: 'W-9 on file', reaches1099: 'At or over the 1099-NEC threshold', yes: 'Yes', no: 'No', total: 'Total',
  threshold: '1099-NEC threshold for payments made in {year}: {amount}', notAdvice: 'A helper for your records, not tax advice.', unknown: 'Unknown musician', untitled: 'Untitled',
};
const lines = (s: string) => s.replace(/^﻿/, '').split('\r\n');

describe('csv', () => {
  it('quotes commas, quotes and line breaks, ends lines with CRLF and starts with a BOM for Excel', () => {
    const out = csv([['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', 3.5], [null, undefined]]);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(lines(out)).toEqual(['a,b', '"x, y","say ""hi"""', '"two\nlines",3.5', ',', '']);
  });
  it('never lets a cell start a spreadsheet formula', () => {
    expect(lines(csv([['=SUM(A1)', '+1', '-2', '@x', 'ok']]))[0]).toBe("'=SUM(A1),'+1,'-2,'@x,ok");
    // Numbers stay numbers, negative ones too; money always has two decimals.
    expect(lines(csv([[-5.5, 0, 120]]))[0]).toBe('-5.5,0,120');
    expect(lines(csv([[amount(-5.5), amount(0), amount(1500), amount(0.125)]]))[0]).toBe('-5.50,0.00,1500.00,0.13');
  });
});

describe('income, by payment date', () => {
  it('lists the client payments recorded in the year, each on its day, with two decimals', () => {
    const out = lines(incomeCsv(rows, 2026, L));
    expect(out[0]).toBe('Date,Gig date,Gig,Client,Type,Amount,Currency,Note');
    expect(out.slice(1, -1)).toEqual([
      '2026-07-04,2026-07-04,Summer Fest Opening,City Parks,Payment,1500.00,USD,Recorded before payment dates: gig date used',
      '2026-08-01,2026-09-12,"Private party, ""Montauk""",\'=Alex Rivera,Deposit,500.00,USD,',
      '2026-09-14,2026-09-12,"Private party, ""Montauk""",\'=Alex Rivera,Balance,1700.00,USD,',
      '2026-10-05,2026-12-06,Hudson Valley Wedding,Emma Parker,Deposit,960.05,USD,',
      // A deposit for next year's gig, received this year: this year's cash.
      '2026-12-15,2027-03-20,Spring Gala,Northwind Conferences,Deposit,1410.00,USD,',
      ',,,,Total,6070.05,USD,',
    ]);
  });
  it('adds up to the overview’s money in', () => {
    expect(moneyFlow(rows, { year: 2026 }).in).toBe(6070.05);
  });
});

describe('expenses, by date', () => {
  it('lists the year’s expenses with mileage as recorded; a US band also gets the IRS rate of that date', () => {
    const out = lines(expensesCsv(rows, 2026, L, { us: true }));
    expect(out[0]).toBe('Date,Category,Description,Gig,Amount,Currency,Distance,Unit,Rate,IRS rate on that date');
    expect(out.slice(1, -1)).toEqual([
      `2026-07-04,TRAVEL,Mileage,Summer Fest Opening,91.20,USD,120,mi,0.76,${irsMileageRate('2026-07-04')}`,
      '2026-09-11,RENTAL,Van rental,"Private party, ""Montauk""",180.00,USD,,,,',
      '2026-11-12,RENT,Rehearsal room; monthly,,320.33,USD,,,,',
      ',,,Total,591.53,USD,,,,',
    ]);
    expect(irsMileageRate('2026-07-04')).toBe(0.76);
  });
  it('elsewhere there is no IRS column', () => {
    expect(lines(expensesCsv(rows, 2026, L, { us: false }))[0]).toBe('Date,Category,Description,Gig,Amount,Currency,Distance,Unit,Rate');
  });
});

describe('payouts, by the day they were paid', () => {
  it('lists what was paid in the year, also for an older gig; unpaid and declined are not payouts', () => {
    const out = lines(payoutsCsv(rows, 2026, L));
    expect(out[0]).toBe('Sent on,Musician,Gig,Gig date,Amount,Currency,Method');
    expect(out.slice(1, -1)).toEqual([
      '2026-01-05,Marta C.,Last year club night,2025-10-10,150.00,USD,Cash',
      '2026-07-06,Leo M.,Summer Fest Opening,2026-07-04,1300.00,USD,Zelle',
      '2026-07-08,Marta C.,Summer Fest Opening,2026-07-04,200.10,USD,Cash',
      '2026-09-15,Leo M.,"Private party, ""Montauk""",2026-09-12,700.00,USD,Venmo',
      ',,,Total,2350.10,USD,',
    ]);
  });
});

describe('1099-NEC threshold (dated table)', () => {
  it('is $2,000 for payments made in 2026 and $600 before', () => {
    expect(nec1099Threshold(2026)).toEqual({ amount: 2000, asOf: 2026 });
    expect(nec1099Threshold(2025)).toEqual({ amount: 600, asOf: 2025 });
    expect(nec1099Threshold(2019).amount).toBe(600);
  });
  it('a later year not in the table yet uses the last known figure and says of which year', () => {
    expect(nec1099Threshold(2031)).toEqual({ amount: 2000, asOf: 2026 });
  });
  it('next year, with no row yet, still has a threshold: the last known one, marked with its year', () => {
    // Never red because the calendar moved: a year missing from the table
    // falls back to the last known figure (the yearly update is on the
    // release checklist, section 6).
    const next = new Date().getFullYear() + 1;
    const { amount, asOf } = nec1099Threshold(next);
    expect(amount).toBe(2000);
    expect(asOf).toBeLessThan(next);
    expect(nec1099Threshold(asOf).amount).toBe(amount);
  });
});

describe('year-end pack', () => {
  const w9 = new Set([payeeKey('member', 'leo')]);
  const pack = yearEndPack(rows, { year: 2026, us: true, w9 });

  it('totals per musician: paid in the year by payment date, and what is still to pay on the year’s gigs', () => {
    const leo = pack.payees.find((p) => p.id === 'leo')!;
    expect(leo).toMatchObject({ kind: 'member', name: 'Leo M.', gigs: 3, paid: 2000, due: 300, w9OnFile: true, reaches1099: true });
    const marta = pack.payees.find((p) => p.id === 'marta')!;
    // 200.10 for the fest + 150 for last year's gig paid in January.
    expect(marta).toMatchObject({ kind: 'member', gigs: 2, paid: 350.1, due: 250.2, w9OnFile: false, reaches1099: false });
    // Declined: no row.
    expect(pack.payees.some((p) => p.id === 'jonah')).toBe(false);
  });

  it('exactly the threshold counts as reaching it', () => {
    expect(pack.threshold).toEqual({ amount: 2000, asOf: 2026 });
    expect(pack.payees.find((p) => p.id === 'leo')!.paid).toBe(2000);
  });

  it('deputies: the fees agreed for the year’s gigs (they are not marked paid in the app)', () => {
    const dana = pack.payees.find((p) => p.kind === 'deputy')!;
    expect(dana).toMatchObject({ id: 'd-dana', name: 'Dana Ruiz', gigs: 2, paid: 0, agreed: 400.5, reaches1099: false, w9OnFile: false });
  });

  it('adds up, and matches the payouts export', () => {
    expect(pack.totals).toEqual({ paid: 2350.1, due: 550.2, unconfirmed: 0, closed: 0, agreed: 400.5 });
  });

  it('outside the US: totals only, no W-9 and no threshold', () => {
    const eu = yearEndPack(rows, { year: 2026, us: false, w9 });
    expect(eu.threshold).toBeNull();
    expect(eu.payees.every((p) => p.w9OnFile === null && p.reaches1099 === null)).toBe(true);
    expect(eu.totals).toEqual(pack.totals);
  });

  it('the CSV: US columns, the threshold line and "not tax advice"', () => {
    const out = lines(yearEndCsv(pack, L, 'USD'));
    expect(out[0]).toBe('Name,Type,Gigs,Received by musicians in 2026,Still owed,Agreed (not marked paid),Currency,W-9 on file,At or over the 1099-NEC threshold');
    expect(out).toContain('Leo M.,Musician,3,2000.00,300.00,,USD,Yes,Yes');
    expect(out).toContain('Marta C.,Musician,2,350.10,250.20,,USD,No,No');
    expect(out).toContain('Dana Ruiz,Sub,2,,,400.50,USD,No,No');
    expect(out).toContain('Total,,,2350.10,550.20,400.50,USD,,');
    expect(out).toContain('"1099-NEC threshold for payments made in 2026: $2,000.00"');
    expect(out).toContain('"A helper for your records, not tax advice."');
  });

  it('a sub booked with no fee: the words in the file, never a zero', () => {
    const free = parseOverviewRows({ gigs: [{ id: 'g', title: 'Loft party', event_date: '2026-05-02', status: 'completed', event_type: 'gig', currency: 'USD', fee: 500 }], payouts: [], deputies: [{ event_id: 'g', deputy_id: 'd-dee', name: 'Dee Park', fee: null }], expenses: [] });
    const out = lines(yearEndCsv(yearEndPack(free, { year: 2026, us: true, currency: 'USD' }), L, 'USD'));
    expect(out).toContain('Dee Park,Sub,1,,,No fee set,USD,No,No');
    expect(out).toContain('Total,,,0.00,0.00,0.00,USD,,');
  });

  it('the CSV elsewhere: totals per musician only', () => {
    const out = lines(yearEndCsv(yearEndPack(rows, { year: 2026, us: false, w9 }), L, 'EUR'));
    expect(out[0]).toBe('Name,Type,Gigs,Received by musicians in 2026,Still owed,Agreed (not marked paid),Currency');
    expect(out.join('\n')).not.toContain('W-9');
    expect(out.join('\n')).not.toContain('1099');
    expect(out.join('\n')).not.toContain('tax advice');
  });
});

describe('isUsBand: US tax words', () => {
  it('a band whose country is US', () => {
    expect(isUsBand({ country: 'US', time_zone: 'Europe/Rome' })).toBe(true);
    expect(isUsBand({ pricing_settings: { country: 'US' } })).toBe(true);
    expect(isUsBand({ country: 'IT', time_zone: 'America/New_York' })).toBe(false);
  });
  it('with no country, a band in an American time zone, whatever its currency', () => {
    expect(isUsBand({ time_zone: 'America/New_York' })).toBe(true);
    expect(isUsBand({ time_zone: 'Pacific/Honolulu' })).toBe(true);
    expect(isUsBand({ time_zone: 'America/Indiana/Knox' })).toBe(true);
    for (const time_zone of ['Pacific/Auckland', 'America/Toronto', 'America/Sao_Paulo', 'America/Puerto_Rico', 'UTC', '', null]) {
      expect(isUsBand({ time_zone })).toBe(false);
    }
    expect(isUsBand(null)).toBe(false);
  });
});

/**
 * Block 7 review H1 (case 180): the exports and the year-end pack took the
 * first gig's currency for every row and added every currency into one total;
 * a euro payout counted toward the $2,000 1099-NEC threshold. Now each row is
 * in its gig's own currency, there is one total per currency, and only the
 * band's currency counts toward the 1099 check.
 */
describe('H1: exports, one total per currency', () => {
  const abroad = parseOverviewRows({
    gigs: [
      { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', currency: 'USD', fee: 1500, payment_status: 'paid', paid_on: '2026-07-05', client_name: 'City Parks' },
      // Saved in euros, in a dollar band (added only here: the demo stays in dollars).
      { id: 'lyon', title: 'Festival Lyon', event_date: '2026-10-17', status: 'completed', event_type: 'festival', currency: 'EUR', fee: 3000, payment_status: 'paid', paid_on: '2026-10-20', client_name: 'Festival Lyon' },
    ],
    payouts: [
      { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 1300, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle' },
      // Paid only in euros, more than the $2,000 threshold: no 1099 for that.
      { event_id: 'lyon', user_id: 'nina', name: 'Nina K.', status: 'confirmed', fee: 2500, paid_at: '2026-10-21T10:00:00Z', paid_on: '2026-10-21', paid_method: 'bank' },
      { event_id: 'lyon', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: null },
    ],
    deputies: [{ event_id: 'lyon', deputy_id: 'd-dana', name: 'Dana Ruiz', fee: 250 }],
    expenses: [
      { id: 'x1', event_id: 'fest', date: '2026-07-04', title: 'Van rental', category: 'RENTAL', amount: 180 },
      { id: 'x2', event_id: 'lyon', date: '2026-10-16', title: 'Train', category: 'TRAVEL', amount: 120 },
      { id: 'x3', event_id: null, date: '2026-11-12', title: 'Rehearsal room', category: 'RENT', amount: 200 },
    ],
  });

  it('income: the euro payment in EUR, a total per currency; the dollars add up to the overview', () => {
    const out = lines(incomeCsv(abroad, 2026, L, 'USD'));
    expect(out).toContain('2026-10-20,2026-10-17,Festival Lyon,Festival Lyon,Payment,3000.00,EUR,');
    expect(out).toContain(',,,,Total,1500.00,USD,');
    expect(out).toContain(',,,,Total,3000.00,EUR,');
    expect(out.join('\n')).not.toContain('4500.00');
    expect(moneyFlow(abroad, { year: 2026, currency: 'USD' }).in).toBe(1500);
  });

  it('expenses: a gig’s expense in its gig’s currency, a band expense in the band’s', () => {
    const out = lines(expensesCsv(abroad, 2026, L, { us: false, currency: 'USD' }));
    expect(out).toContain('2026-10-16,TRAVEL,Train,Festival Lyon,120.00,EUR,,,');
    expect(out).toContain('2026-11-12,RENT,Rehearsal room,,200.00,USD,,,');
    expect(out).toContain(',,,Total,380.00,USD,,,');
    expect(out).toContain(',,,Total,120.00,EUR,,,');
  });

  it('payouts: the euro payout in EUR, a total per currency', () => {
    const out = lines(payoutsCsv(abroad, 2026, L, 'USD'));
    expect(out).toContain('2026-10-21,Nina K.,Festival Lyon,2026-10-17,2500.00,EUR,Bank transfer');
    expect(out).toContain(',,,Total,1300.00,USD,');
    expect(out).toContain(',,,Total,2500.00,EUR,');
  });

  it('year-end pack: euros kept apart and never toward the 1099-NEC threshold', () => {
    const pack = yearEndPack(abroad, { year: 2026, us: true, currency: 'USD' });
    const nina = pack.payees.find((p) => p.id === 'nina')!;
    expect(nina).toMatchObject({ paid: 0, reaches1099: false, gigs: 1 });
    expect(nina.other).toEqual([{ currency: 'EUR', gigs: 1, paid: 2500, due: 0, unconfirmed: 0, closed: 0, agreed: 0 }]);
    const leo = pack.payees.find((p) => p.id === 'leo')!;
    expect(leo).toMatchObject({ paid: 1300, due: 0, gigs: 2 });
    expect(leo.other).toEqual([{ currency: 'EUR', gigs: 1, paid: 0, due: 300, unconfirmed: 0, closed: 0, agreed: 0 }]);
    expect(pack.payees.find((p) => p.kind === 'deputy')).toMatchObject({ agreed: 0, other: [{ currency: 'EUR', gigs: 1, paid: 0, due: 0, unconfirmed: 0, closed: 0, agreed: 250 }] });
    expect(pack.totals).toEqual({ paid: 1300, due: 0, unconfirmed: 0, closed: 0, agreed: 0 });
    expect(pack.otherTotals).toEqual([{ currency: 'EUR', paid: 2500, due: 300, unconfirmed: 0, closed: 0, agreed: 250 }]);
  });

  it('year-end CSV: a row per currency and a total per currency', () => {
    const out = lines(yearEndCsv(yearEndPack(abroad, { year: 2026, us: true, currency: 'USD' }), L, 'USD'));
    expect(out).toContain('Leo M.,Musician,1,1300.00,0.00,,USD,No,No');
    expect(out).toContain('Leo M.,Musician,1,0.00,300.00,,EUR,,');
    // Only euros: no empty dollar row, no 1099 answer.
    expect(out).toContain('Nina K.,Musician,1,2500.00,0.00,,EUR,,');
    expect(out.filter((x) => x.startsWith('Nina K.'))).toHaveLength(1);
    expect(out).toContain('Dana Ruiz,Sub,1,,,250.00,EUR,,');
    expect(out).toContain('Total,,,1300.00,0.00,0.00,USD,,');
    expect(out).toContain('Total,,,2500.00,300.00,250.00,EUR,,');
  });
});

describe('a pay typed again as an expense: once in the year’s files', () => {
  const make = (o: { pay?: Record<string, unknown>; typed?: Record<string, unknown>; gig?: Record<string, unknown> } = {}) =>
    parseOverviewRows({
      gigs: [{ id: 'g', title: 'Rooftop wedding', event_date: '2026-11-28', status: 'completed', event_type: 'wedding', currency: 'USD', fee: 1000, ...o.gig }],
      payouts: [{ event_id: 'g', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 200, paid_at: '2026-11-29T15:00:00Z', paid_on: '2026-11-29', received_at: '2026-11-30T15:00:00Z', ...o.pay }],
      expenses: [
        { id: 'x', event_id: 'g', date: '2026-11-29', title: 'Cash to Marta', category: 'OTHER', amount: 200, ...o.typed },
        { id: 'p', event_id: 'g', date: '2026-11-28', title: 'Parking', category: 'PARKING', amount: 40 },
      ],
    });
  const files = (r: ReturnType<typeof make>, year = 2026) => {
    const total = (text: string) => Number(lines(text).filter((x) => x.includes('Total')).pop()!.match(/Total,([\d.]+)/)![1]);
    const expenses = expensesCsv(r, year, L, { us: true, currency: 'USD' });
    return { typed: expenses.includes('Cash to Marta'), expenses: total(expenses), payouts: total(payoutsCsv(r, year, L, 'USD')) };
  };

  it('confirmed in the year: in the payouts, not in the expenses', () => expect(files(make())).toEqual({ typed: false, expenses: 40, payouts: 200 }));
  it('typed on no gig: it stays, whoever it names', () => expect(files(make({ typed: { event_id: null } }))).toEqual({ typed: true, expenses: 240, payouts: 200 }));
  it('sent and not confirmed: no payout in the file, so the expense stays', () => expect(files(make({ pay: { received_at: null } }))).toEqual({ typed: true, expenses: 240, payouts: 0 }));
  it('paid in another year: the expense stays in its own', () => {
    const r = make({ pay: { paid_at: '2027-01-04T15:00:00Z', paid_on: '2027-01-04' }, typed: { date: '2026-12-30' } });
    expect(files(r)).toEqual({ typed: true, expenses: 240, payouts: 0 });
    expect(files(r, 2027)).toEqual({ typed: false, expenses: 0, payouts: 200 });
  });
  it('for something else, or one the app can’t place: it stays', () => {
    expect(files(make({ typed: { category: 'RENTAL' } })).typed).toBe(true);
    expect(files(make({ typed: { category: 'TRAVEL' } })).typed).toBe(true);
  });
  /** The expenses of $200 left in the file, on a gig with these musicians and subs (all paid $200 and confirmed, unless told). */
  const left = (titles: string[], people: ({ name: string } & Record<string, unknown>)[] = [{ name: 'Marta C.' }], subs: string[] = []) => {
    const base = make();
    const [pay] = base.payouts;
    const text = expensesCsv(
      {
        ...base,
        payouts: people.map((p, i) => ({ ...pay, userId: `u${i}`, ...p })),
        deputies: subs.map((name, i) => ({ eventId: 'g', deputyId: `d${i}`, name, fee: 200 })),
        expenses: titles.map((title, i) => ({ ...base.expenses[0], id: `x${i}`, title })),
      },
      2026, L, { us: true, currency: 'USD' },
    );
    return titles.filter((title) => text.includes(title.includes(',') ? `,"${title}",` : `,${title},`));
  };
  it('another expense of the same amount as a pay: it stays', () => {
    expect(left(['Sound engineer'])).toEqual(['Sound engineer']);
    // Part of a word is not a name.
    expect(left(['Martas van', 'Smarta lights'])).toEqual(['Martas van', 'Smarta lights']);
    // The one that names the musician goes, whichever was typed first.
    expect(left(['Sound engineer', 'Marta'])).toEqual(['Sound engineer']);
  });
  it('a sub with the same fee, who is never in the payouts file: it stays', () => {
    expect(left(['Rosa Diaz', 'Cash for Rosa'], undefined, ['Rosa Diaz'])).toEqual(['Rosa Diaz', 'Cash for Rosa']);
    // The sub has the musician's first name.
    expect(left(['Marta'], undefined, ['Marta Ruiz'])).toEqual(['Marta']);
    expect(left(['Marta Ruiz'], undefined, ['Marta Ruiz'])).toEqual(['Marta Ruiz']);
    expect(left(['Marta C.'], undefined, ['Marta Ruiz'])).toEqual([]);
  });
  it('the musician’s name, first or full, any case, with or without accents', () => {
    for (const title of ['Marta', 'Marta’s pay', 'Cash for Marta C.', 'MARTA pay', 'marta c', 'Màrta (drums)']) expect(left([title]), title).toEqual([]);
    expect(left(['Jose'], [{ name: 'José Álvarez' }])).toEqual([]);
    expect(left(['José A.', 'jose alvarez'], [{ name: 'José Álvarez' }])).toEqual(['jose alvarez']);
    expect(left(['Marta R.'])).toEqual(['Marta R.']);
    expect(left(['Marta'], [{ name: null as unknown as string }])).toEqual(['Marta']);
  });
  it('someone else with that first name, or a name that is also a word: it stays', () => {
    for (const title of ['Marta Ruiz', 'Cash for Marta Ruiz', 'marta ruiz', 'MARTA RUIZ']) expect(left([title]), title).toEqual([title]);
    for (const [name, title] of [['A. Rossi', 'A new cable'], ['J. Smith', 'J hooks'], ['DJ Max', 'DJ controller'], ['Big Joe', 'Big amp'], ['St. Vincent', 'St. Mary hall fee'], ['Van Morrison', 'Van rental'], ['Bill Evans', 'Bill from the venue'], ['मीरा', 'मोर पंख']])
      expect(left([title], [{ name }]), title).toEqual([title]);
    for (const [name, title] of [['A. Rossi', 'Cash for A. Rossi'], ['DJ Max', 'DJ Max'], ['Bill Evans', 'bill evans pay'], ['Łukasz Nowak', 'Cash for Lukasz'], ['मीरा', 'मीरा']])
      expect(left([title], [{ name }]), title).toEqual([]);
  });
  it('two musicians with the same first name', () => {
    const both = [{ name: 'Marta C.' }, { name: 'Marta R.' }];
    // Each pay is one line, no more.
    expect(left(['Marta'], both)).toEqual([]);
    expect(left(['Cash Marta', 'Marta C.', 'Marta'], both)).toHaveLength(1);
    // Only one of them is in the file: which one is meant isn't sure without the rest of the name.
    const one = [both[0], { ...both[1], receivedAt: null }];
    expect(left(['Marta'], one)).toEqual(['Marta']);
    expect(left(['Marta C.'], one)).toEqual([]);
    expect(left(['Marta R.'], one)).toEqual(['Marta R.']);
    expect(left(['Marta'], [both[0], { ...both[1], fee: 300 }])).toEqual(['Marta']);
  });
  it('two people named: not one’s pay', () => {
    const both = [{ name: 'Marta C.' }, { name: 'Leo M.' }];
    expect(left(['Marta and Leo', 'Marta C. + Leo'], both)).toEqual(['Marta and Leo', 'Marta C. + Leo']);
    for (const title of ['Marta + Leo', 'Marta & Leo', 'Marta, Leo', 'Marta/Leo']) expect(left([title], both), title).toEqual([title]);
    // A short name, or one that is also a word, is someone else too: a musician's or a sub's.
    const cash = [{ name: 'Marta C.' }];
    expect(left(['Marta and Jo'], [...cash, { name: 'Jo Smith' }])).toEqual(['Marta and Jo']);
    expect(left(['Marta and Jo'], cash, ['Jo Smith'])).toEqual(['Marta and Jo']);
    expect(left(['Marta and Bill'], cash, ['Bill Evans'])).toEqual(['Marta and Bill']);
    for (const title of ['Marta', 'Cash for Marta C.', 'MARTA pay']) expect(left([title], both, ['Jo Smith']), title).toEqual([]);
    expect(left(['Marta C. and Marta R.'], [{ name: 'Marta C.' }, { name: 'Marta R.' }])).toEqual(['Marta C. and Marta R.']);
  });
  it('a gig in euros: in its own currency', () => {
    const r = make({ gig: { currency: 'EUR' } });
    expect(expensesCsv(r, 2026, L, { us: true, currency: 'USD' })).not.toContain('Cash to Marta');
    expect(payoutsCsv(r, 2026, L, 'USD')).toContain('200.00,EUR');
  });
});
