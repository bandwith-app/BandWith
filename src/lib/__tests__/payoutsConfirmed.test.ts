/**
 * M1 (migration 221): a payout is SENT when the admin marks it and PAID only
 * when the member confirms; shares stay locked until the client has paid in
 * full; the pay links and what "Copy and pay" copies.
 */
import { describe, it, expect } from 'vitest';
import {
  PAYOUT_CLOSE_AFTER_DAYS,
  PAYOUT_METHODS,
  PAYOUT_METHODS_207,
  asPayoutMethod,
  canCloseUnconfirmed,
  payoutState,
  receiptOverdue,
  sharesLocked,
  statementStatus,
  playedTotal,
  statementTotals,
  type StatementRow,
} from '../payouts';
import { cleanHandle, payAction, payAmount, payNote, payWay } from '../payLinks';

const row = (over: Partial<StatementRow>): StatementRow => ({
  eventId: 'e', title: 'Gig', date: '2026-07-04', venue: null, fee: 250, paidAt: null, method: null, paidOn: null, note: null, ...over,
});

describe('payout methods (221)', () => {
  it('the six of 207 plus the ones by country, and no other', () => {
    expect([...PAYOUT_METHODS].sort()).toEqual(
      ['bank', 'bizum', 'cash', 'cashapp', 'check', 'interac', 'other', 'payid', 'paypal', 'revolut', 'satispay', 'upi', 'venmo', 'wise', 'zelle'],
    );
    for (const m of PAYOUT_METHODS_207) expect(PAYOUT_METHODS).toContain(m);
    expect(asPayoutMethod('cashapp')).toBe('cashapp');
    // No Russia-specific method (owner, 12-05).
    for (const m of ['sbp', 'mir', 'yoomoney', 'qiwi']) expect(asPayoutMethod(m)).toBeNull();
  });
});

describe('where a payout stands', () => {
  it('due → sent (the admin marked it) → paid (the member confirmed)', () => {
    expect(payoutState({ paidAt: null, receivedAt: null })).toBe('due');
    expect(payoutState({ paidAt: '2026-12-01T10:00:00Z', receivedAt: null })).toBe('sent');
    expect(payoutState({ paidAt: '2026-12-01T10:00:00Z', receivedAt: '2026-12-02T08:00:00Z' })).toBe('paid');
  });
  it('rows read without receipts (a database before 221) stay paid, as they were', () => {
    expect(payoutState({ paidAt: '2026-12-01T10:00:00Z' })).toBe('paid');
  });
  it('a receipt without a payout is nothing', () => {
    expect(payoutState({ paidAt: null, receivedAt: '2026-12-02T08:00:00Z' })).toBe('due');
  });

  it('paid but not confirmed is chased after 3 days, not before', () => {
    const sent = { paidAt: '2026-12-01T10:00:00Z', receivedAt: null };
    expect(receiptOverdue(sent, new Date('2026-12-04T09:59:00Z'))).toBe(false);
    expect(receiptOverdue(sent, new Date('2026-12-04T10:00:00Z'))).toBe(true);
    expect(receiptOverdue({ ...sent, receivedAt: '2026-12-02T08:00:00Z' }, new Date('2026-12-20T10:00:00Z'))).toBe(false);
    expect(receiptOverdue({ paidAt: null, receivedAt: null }, new Date('2026-12-20T10:00:00Z'))).toBe(false);
  });
});

describe('an admin closes a payout nobody confirmed (owner, 12-06: after 30 days)', () => {
  const now = new Date('2026-12-31T12:00:00Z');
  it('30 days after it was sent, not a second before', () => {
    expect(PAYOUT_CLOSE_AFTER_DAYS).toBe(30);
    expect(canCloseUnconfirmed({ paidAt: '2026-12-01T12:00:00Z', receivedAt: null }, now)).toBe(true);
    expect(canCloseUnconfirmed({ paidAt: '2026-10-01T12:00:00Z', receivedAt: null }, now)).toBe(true);
    expect(canCloseUnconfirmed({ paidAt: '2026-12-01T12:00:01Z', receivedAt: null }, now)).toBe(false);
    expect(canCloseUnconfirmed({ paidAt: '2026-12-28T12:00:00Z', receivedAt: null }, now)).toBe(false);
  });
  it('only a payout that was sent and is still open', () => {
    expect(canCloseUnconfirmed({ paidAt: null, receivedAt: null }, now)).toBe(false);
    expect(canCloseUnconfirmed({ paidAt: '2026-10-01T12:00:00Z', receivedAt: '2026-10-02T12:00:00Z' }, now)).toBe(false);
    // A database before 221: nothing to close, paid was closed.
    expect(canCloseUnconfirmed({ paidAt: '2026-10-01T12:00:00Z' }, now)).toBe(false);
    expect(canCloseUnconfirmed({ paidAt: 'not a date', receivedAt: null }, now)).toBe(false);
  });
});

describe('locked shares', () => {
  it('client not settled → locked', () => {
    expect(sharesLocked({ bandGig: true, fee: 2400, paymentStatus: 'pending' })).toBe(true);
    expect(sharesLocked({ bandGig: true, fee: 2400, paymentStatus: 'partial' })).toBe(true);
    expect(sharesLocked({ bandGig: true, fee: '2400', paymentStatus: null })).toBe(true);
  });
  it('paid in full → open', () => {
    expect(sharesLocked({ bandGig: true, fee: 2400, paymentStatus: 'paid' })).toBe(false);
    expect(sharesLocked({ bandGig: true, fee: 2400, paymentStatus: 'PAID' })).toBe(false);
  });
  it('nothing to collect, or a personal gig: never locked', () => {
    expect(sharesLocked({ bandGig: true, fee: 0, paymentStatus: 'pending' })).toBe(false);
    expect(sharesLocked({ bandGig: true, fee: null, paymentStatus: 'tbd' })).toBe(false);
    expect(sharesLocked({ bandGig: false, fee: 300, paymentStatus: 'pending' })).toBe(false);
  });
});

describe('a statement with payouts waiting for "Received"', () => {
  const today = '2026-12-10';
  const rows = [
    row({ eventId: 'a', date: '2026-07-04', fee: 200, paidAt: '2026-07-06T10:00:00Z', receivedAt: '2026-07-06T18:00:00Z' }),
    row({ eventId: 'b', date: '2026-11-25', fee: 250.1, paidAt: '2026-12-01T10:00:00Z', receivedAt: null }),
    row({ eventId: 'c', date: '2026-11-28', fee: 250.2 }),
    row({ eventId: 'd', date: '2026-12-20', fee: 300 }),
  ];
  it('paid = confirmed; sent is its own state', () => {
    expect(rows.map((r) => statementStatus(r, today))).toEqual(['paid', 'sent', 'due', 'upcoming']);
  });
  it('the totals keep them apart and still add up', () => {
    expect(statementTotals(rows, today)).toEqual({ gigs: 4, paid: 200, closed: 0, sent: 250.1, due: 250.2, upcoming: 300, total: 1000.3 });
    // Closed by an admin: never "Received", nor owed again; the gigs played are worth the same.
    const shut = statementTotals(rows.map((r) => (statementStatus(r, today) === 'paid' ? { ...r, closedByAdmin: true } : r)), today);
    expect(shut).toEqual({ gigs: 4, paid: 0, closed: 200, sent: 250.1, due: 250.2, upcoming: 300, total: 1000.3 });
    expect(playedTotal(shut)).toBe(700.3);
  });
});

describe('pay links', () => {
  const what = { amount: 250, currency: 'USD', note: 'Hudson Valley Wedding · Dec 6' };

  it('which methods open a link, which copy, which are marked by hand', () => {
    expect(['paypal', 'venmo', 'cashapp', 'revolut', 'wise', 'upi'].map((m) => payWay(asPayoutMethod(m)!))).toEqual(Array(6).fill('open'));
    expect(['zelle', 'bank', 'bizum', 'satispay', 'interac', 'payid', 'other'].map((m) => payWay(asPayoutMethod(m)!))).toEqual(Array(7).fill('copy'));
    expect([payWay('cash'), payWay('check')]).toEqual(['manual', 'manual']);
  });

  it('the note is "<event> · <date>" and the amount has no symbol', () => {
    expect(payNote('Hudson Valley Wedding', 'Dec 6')).toBe('Hudson Valley Wedding · Dec 6');
    expect(payNote('', 'Dec 6')).toBe('Dec 6');
    expect(payAmount(250)).toBe('250');
    expect(payAmount(250.5)).toBe('250.50');
    expect(payAmount(1234.567)).toBe('1234.57');
  });

  it('a handle is cleaned of what people paste around it', () => {
    expect(cleanHandle('paypal', ' https://www.paypal.me/martac/ ')).toBe('martac');
    expect(cleanHandle('paypal', 'paypal.me/martac')).toBe('martac');
    expect(cleanHandle('paypal', '@martac')).toBe('martac');
    expect(cleanHandle('venmo', 'https://venmo.com/u/Marta-C')).toBe('Marta-C');
    expect(cleanHandle('venmo', '@Marta-C')).toBe('Marta-C');
    expect(cleanHandle('cashapp', 'https://cash.app/$martac')).toBe('martac');
    expect(cleanHandle('cashapp', '$martac')).toBe('martac');
    expect(cleanHandle('revolut', 'https://revolut.me/martac')).toBe('martac');
    expect(cleanHandle('wise', 'https://wise.com/pay/me/martac')).toBe('martac');
    expect(cleanHandle('upi', ' marta@okbank ')).toBe('marta@okbank');
    expect(cleanHandle('bank', ' IT60 X054 2811 1010 0000 0123 456 ')).toBe('IT60 X054 2811 1010 0000 0123 456');
  });

  it('PayPal: paypal.me/<user>/<amount><currency>', () => {
    expect(payAction({ method: 'paypal', handle: 'paypal.me/martac', ...what })).toEqual({ way: 'open', url: 'https://paypal.me/martac/250USD', recipient: 'martac' });
    expect(payAction({ method: 'paypal', handle: 'martac', ...what, amount: 250.5, currency: null }).url).toBe('https://paypal.me/martac/250.50');
  });
  it('PayPal by email has no link: the email is copied', () => {
    expect(payAction({ method: 'paypal', handle: 'marta@example.com', ...what })).toEqual({ way: 'copy', recipient: 'marta@example.com' });
  });
  it('Venmo: pay, amount, note, private', () => {
    const a = payAction({ method: 'venmo', handle: '@Marta-C', ...what });
    expect(a.way).toBe('open');
    const u = new URL(a.url!);
    expect(u.origin + u.pathname).toBe('https://venmo.com/');
    expect(Object.fromEntries(u.searchParams)).toEqual({ txn: 'pay', audience: 'private', recipients: 'Marta-C', amount: '250', note: 'Hudson Valley Wedding · Dec 6' });
  });
  it('Cash App: cash.app/$tag/<amount>', () => {
    expect(payAction({ method: 'cashapp', handle: '$martac', ...what }).url).toBe('https://cash.app/$martac/250');
  });
  it('UPI: upi://pay?pa=&am=&tn=', () => {
    const a = payAction({ method: 'upi', handle: 'marta@okbank', amount: 4000, currency: 'INR', note: 'Mumbai Sangeet · Dec 6' });
    expect(a.way).toBe('open');
    expect(a.url!.startsWith('upi://pay?')).toBe(true);
    const q = new URLSearchParams(a.url!.slice('upi://pay?'.length));
    expect(q.get('pa')).toBe('marta@okbank');
    expect(q.get('am')).toBe('4000');
    expect(q.get('tn')).toBe('Mumbai Sangeet · Dec 6');
    expect(q.get('cu')).toBe('INR');
  });
  // Simulator gate 12-18 #1: Venmo and Cash App pay only in USD, UPI only in INR. A £325
  // payout never becomes a $325 link: the handle is copied and the sheet says why.
  it('Venmo, Cash App and UPI in another currency: no link with an amount, the handle is copied', () => {
    const gbp = { ...what, amount: 325, currency: 'GBP' };
    expect(payAction({ method: 'venmo', handle: '@Marta-C', ...gbp })).toEqual({ way: 'copy', recipient: 'Marta-C', onlyIn: 'USD' });
    expect(payAction({ method: 'cashapp', handle: '$martac', ...gbp })).toEqual({ way: 'copy', recipient: 'martac', onlyIn: 'USD' });
    expect(payAction({ method: 'upi', handle: 'marta@okbank', ...gbp })).toEqual({ way: 'copy', recipient: 'marta@okbank', onlyIn: 'INR' });
    // USD (or a currency not known): the links as before.
    expect(payAction({ method: 'venmo', handle: '@Marta-C', ...what, currency: 'usd' }).way).toBe('open');
    expect(payAction({ method: 'cashapp', handle: '$martac', ...what, currency: null }).url).toBe('https://cash.app/$martac/250');
  });
  it('Revolut and Wise open the member’s link; the amount is copied, not promised in the link', () => {
    expect(payAction({ method: 'revolut', handle: '@martac', ...what })).toEqual({ way: 'open', url: 'https://revolut.me/martac', recipient: 'martac', copyAmount: true });
    expect(payAction({ method: 'wise', handle: 'martac', ...what })).toEqual({ way: 'open', url: 'https://wise.com/pay/me/martac', recipient: 'martac', copyAmount: true });
  });
  it('Zelle, IBAN, Bizum, Satispay, Interac, PayID, Other: the recipient is copied', () => {
    for (const m of ['zelle', 'bank', 'bizum', 'satispay', 'interac', 'payid', 'other'] as const)
      expect(payAction({ method: m, handle: ' +1 917 555 0142 ', ...what })).toEqual({ way: 'copy', recipient: '+1 917 555 0142' });
  });
  it('cash and check are marked by hand; no handle, nothing to open or copy', () => {
    expect(payAction({ method: 'cash', handle: null, ...what })).toEqual({ way: 'manual' });
    expect(payAction({ method: 'check', handle: 'ignored', ...what })).toEqual({ way: 'manual' });
    expect(payAction({ method: 'venmo', handle: '   ', ...what })).toEqual({ way: 'manual' });
  });
  it('a handle cannot smuggle a path or a query into the link', () => {
    expect(payAction({ method: 'paypal', handle: 'martac/../evil?x=1', ...what }).url).toBe('https://paypal.me/martac/250USD');
    expect(payAction({ method: 'cashapp', handle: '$marta c#frag', ...what }).url).toBe('https://cash.app/$marta/250');
    expect(payAction({ method: 'revolut', handle: 'javascript:alert(1)', ...what }).url).toBe('https://revolut.me/javascript');
  });
});
