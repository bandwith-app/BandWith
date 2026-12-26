/**
 * Plan F3: a payout says how and when; a statement adds up one musician's
 * gigs for a period (paid, due, coming up).
 */
import { describe, it, expect } from 'vitest';
import {
  PAYOUT_METHODS,
  asPayoutMethod,
  cleanPayoutNote,
  paidSummary,
  payoutDay,
  statementRange,
  statementStatus,
  statementTotals,
  statementTotalsByCurrency,
  moneyByCurrency,
  moneyIn,
  type StatementRow,
} from '../payouts';

const row = (over: Partial<StatementRow>): StatementRow => ({
  eventId: 'e', title: 'Gig', date: '2026-07-04', venue: null, fee: 250, paidAt: null, method: null, paidOn: null, note: null, ...over,
});
const labels = {
  zelle: 'Zelle', venmo: 'Venmo', paypal: 'PayPal', cash: 'Cash', check: 'Check', bank: 'Bank transfer',
  cashapp: 'Cash App', revolut: 'Revolut', wise: 'Wise', upi: 'UPI', bizum: 'Bizum', satispay: 'Satispay', interac: 'Interac', payid: 'PayID', other: 'Other',
};
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

describe('payout methods', () => {
  it('still hold the six of 207 (221 adds the ones by country: payoutsConfirmed.test)', () => {
    for (const m of ['zelle', 'venmo', 'paypal', 'cash', 'check', 'bank']) expect([...PAYOUT_METHODS]).toContain(m);
    expect(asPayoutMethod('zelle')).toBe('zelle');
    expect(asPayoutMethod('bitcoin')).toBeNull();
    expect(asPayoutMethod(null)).toBeNull();
  });

  it('a note is trimmed, empty is none, 120 characters at most', () => {
    expect(cleanPayoutNote('  Sent after the gig ')).toBe('Sent after the gig');
    expect(cleanPayoutNote('   ')).toBeNull();
    expect(cleanPayoutNote('x'.repeat(200))).toHaveLength(120);
  });
});

describe('the paid line of a musician', () => {
  it('"Paid · Zelle · Dec 6"', () => {
    expect(paidSummary({ paidAt: '2026-12-06T23:10:00Z', method: 'zelle', paidOn: '2026-12-06' }, { paid: 'Paid', methods: labels, day })).toBe('Paid · Zelle · Dec 6');
  });
  it('marked by an older app: no method, the day it was ticked', () => {
    const local = new Date(2026, 6, 5, 9, 0).toISOString();
    expect(payoutDay({ paidAt: local, paidOn: null })).toBe('2026-07-05');
    expect(paidSummary({ paidAt: local, method: null, paidOn: null }, { paid: 'Paid', methods: labels, day })).toBe('Paid · Jul 5');
  });
  it('not paid: nothing', () => {
    expect(paidSummary({ paidAt: null, method: 'cash', paidOn: '2026-12-06' }, { paid: 'Paid', methods: labels, day })).toBe('');
    expect(payoutDay({ paidAt: null, paidOn: '2026-12-06' })).toBeNull();
  });
});

describe('statement', () => {
  const today = '2026-12-01';
  const rows = [
    row({ eventId: 'a', date: '2026-07-04', fee: 200, paidAt: '2026-07-06T10:00:00Z', method: 'zelle', paidOn: '2026-07-06' }),
    row({ eventId: 'b', date: '2026-11-25', fee: 250.1 }),
    row({ eventId: 'c', date: '2026-11-28', fee: 250.2 }),
    row({ eventId: 'd', date: '2026-12-06', fee: 300 }),
    row({ eventId: 'e', date: '2026-12-20', fee: 300, paidAt: '2026-11-30T10:00:00Z', method: 'cash', paidOn: '2026-11-30' }),
  ];

  it('a gig is paid, due once played, or coming up', () => {
    expect(rows.map((r) => statementStatus(r, today))).toEqual(['paid', 'due', 'due', 'upcoming', 'paid']);
    expect(statementStatus(row({ date: today }), today)).toBe('upcoming');
  });

  it('totals add up to the cent', () => {
    expect(statementTotals(rows, today)).toEqual({ gigs: 5, paid: 500, closed: 0, sent: 0, due: 500.3, upcoming: 300, total: 1300.3 });
    expect(statementTotals([], today)).toEqual({ gigs: 0, paid: 0, closed: 0, sent: 0, due: 0, upcoming: 0, total: 0 });
  });

  it('periods: this year, last year, a custom range', () => {
    expect(statementRange('this_year', today)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(statementRange('last_year', today)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(statementRange('custom', today, { from: '2026-03-01', to: '2026-05-31' })).toEqual({ from: '2026-03-01', to: '2026-05-31' });
    expect(statementRange('custom', today, { from: '2026-06-01', to: '2026-05-31' })).toBeNull();
    expect(statementRange('custom', today, { from: '', to: '2026-05-31' })).toBeNull();
  });
});

// Final total audit #4: € and $ gigs are never added up into one number.
describe('statement totals per currency', () => {
  const fmt = (n: number) => `B${n}`;
  const rows = [
    row({ eventId: 'a', date: '2026-03-01', fee: 300, currency: 'EUR' }),
    row({ eventId: 'b', date: '2026-04-01', fee: 200, currency: 'usd' }),
    row({ eventId: 'c', date: '2026-05-01', fee: 100, currency: 'USD' }),
  ];

  it('groups the totals by the gig’s currency, most gigs first', () => {
    const groups = statementTotalsByCurrency(rows, '2026-12-01');
    expect(groups.map((g) => [g.currency, g.totals.due, g.totals.gigs])).toEqual([['USD', 300, 2], ['EUR', 300, 1]]);
  });

  it('says each total in its own currency', () => {
    const groups = statementTotalsByCurrency(rows, '2026-12-01');
    expect(moneyByCurrency(groups, (t) => t.due, fmt)).toBe('$300 · €300');
    // Nothing in any currency: one zero, in the first.
    expect(moneyByCurrency(groups, (t) => t.paid, fmt)).toBe('$0');
  });

  it('a row with no currency known uses the caller’s format', () => {
    expect(moneyIn(fmt, null)(5)).toBe('B5');
    expect(moneyIn(fmt, 'GBP')(150)).toBe('£150');
    expect(statementTotalsByCurrency([], '2026-12-01')).toEqual([{ currency: null, totals: statementTotals([], '2026-12-01') }]);
  });
});
