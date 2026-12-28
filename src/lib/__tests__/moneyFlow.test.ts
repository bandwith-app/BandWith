/**
 * Money in, money out, left (hub, Dec 22): the same numbers on Money flow and in Analytics.
 * Money flow added up only what was typed by hand: a client's payment recorded on the gig never
 * reached it ("Revenue $0"), a payout neither. And what is on a gig AND typed counts once.
 */
import { describe, expect, it } from 'vitest';
import { moneyFlow, withoutTwice } from '@/lib/moneyFlow';
import { moneyOverview, parseOverviewRows, type OverviewRows, type TypedMoney } from '@/lib/moneyOverview';

const gig = (over: Record<string, unknown>) => ({
  id: 'wedding', title: 'Hudson Valley Wedding', event_date: '2026-10-10', status: 'completed', event_type: 'wedding', currency: 'USD', fee: 2000,
  deposit_amount: 500, deposit_paid: true, deposit_paid_on: '2026-09-01', payment_status: 'paid', paid_on: '2026-10-12', ...over,
});
const pay = (user: string, name: string, fee: number, over: Record<string, unknown> = {}) => ({
  event_id: 'wedding', user_id: user, name, status: 'confirmed', fee, paid_at: '2026-10-14T15:00:00Z', paid_on: '2026-10-14', paid_method: 'zelle', received_at: '2026-10-15T15:00:00Z', ...over,
});
const typed = (id: string, over: Partial<TypedMoney> = {}): TypedMoney => ({
  id, type: 'expense', eventId: null, date: '2026-10-15', title: id, category: 'OTHER', amount: 250, currency: null, ...over,
});
const make = (o: { gigs?: unknown[]; payouts?: unknown[]; typed?: TypedMoney[] } = {}): OverviewRows => {
  const all = o.typed ?? [];
  return {
    ...parseOverviewRows({
      gigs: o.gigs ?? [gig({})],
      payouts: o.payouts ?? [pay('leo', 'Leo M.', 300), pay('marta', 'Marta C.', 250)],
      deputies: [],
      expenses: all.filter((t) => t.type === 'expense').map((t) => ({ id: t.id, event_id: t.eventId, date: t.date, title: t.title, category: t.category, amount: t.amount })),
    }),
    income: all.filter((t) => t.type === 'income'),
  };
};
const flowOf = (o: Parameters<typeof make>[0] = {}, currency = 'USD') => moneyFlow(make(o), { year: 2026, currency });

describe('money in, out and left', () => {
  it('payments recorded on a gig count with nothing typed by hand', () => {
    expect(flowOf()).toMatchObject({ in: 2000, out: 550, left: 1450, sent: 0, once: {}, check: [] });
  });

  it('F3: each recorded payment of the year is a line, and the lines are the totals', () => {
    const f = flowOf();
    expect(f.moved!.map((m) => [m.type, m.date, m.amount, m.eventId])).toEqual([['expense', '2026-10-14', 550, 'wedding'], ['income', '2026-10-12', 1500, 'wedding'], ['income', '2026-09-01', 500, 'wedding']]);
    expect(moneyFlow(make(), { year: 2027, currency: 'USD' }).moved).toEqual([]);
    // Typed by hand too: that entry's line is enough.
    expect(flowOf({ typed: [typed('dep', { type: 'income', amount: 500, date: '2026-09-02' })] }).moved!.filter((m) => m.typed)).toMatchObject([{ amount: 500, typed: 'dep' }]);
    expect(flowOf({ typed: [typed('Cash for Marta', { date: '2026-10-14' })] }).moved![0]).toMatchObject({ type: 'expense', amount: 300 });
  });

  it('other income and expenses typed by hand are added on their day', () => {
    const f = flowOf({ typed: [typed('shirts', { type: 'income', category: 'MERCHANDISE', amount: 140, date: '2026-10-20' }), typed('room', { category: 'STUDIO', amount: 320, date: '2026-11-12' })] });
    expect(f).toMatchObject({ in: 2140, out: 870, left: 1270 });
    expect(f.months['2026-09']).toMatchObject({ in: 500, out: 0 });
    expect(f.months['2026-10']).toMatchObject({ in: 1640, out: 550 });
    expect(f.months['2026-11']).toMatchObject({ in: 0, out: 320 });
  });

  it('money sent to a musician went out, and the part not confirmed is said apart', () => {
    expect(flowOf({ payouts: [pay('leo', 'Leo M.', 300), pay('marta', 'Marta C.', 250, { received_at: null })] })).toMatchObject({ out: 550, sent: 250 });
  });

  it('a payout undone, or never sent, is not money out', () => {
    expect(flowOf({ payouts: [pay('leo', 'Leo M.', 300), pay('marta', 'Marta C.', 250, { paid_at: null, paid_on: null, received_at: null })] })).toMatchObject({ out: 300, sent: 0 });
  });

  it('a cancelled gig: the deposit kept stays in, a payout never sent isn’t out', () => {
    const f = flowOf({ gigs: [gig({ status: 'cancelled', payment_status: 'partial', paid_on: null })], payouts: [pay('leo', 'Leo M.', 300, { paid_at: null, paid_on: null, received_at: null })] });
    expect(f).toMatchObject({ in: 500, out: 0, left: 500 });
  });

  it('the year goes by the day the money moved, not by the gig’s date', () => {
    const f = flowOf({
      gigs: [gig({ id: 'wedding', event_date: '2025-12-28', deposit_paid_on: '2025-11-01', paid_on: '2026-01-03' }), gig({ id: 'next', event_date: '2027-02-06', deposit_paid_on: '2026-12-31', payment_status: 'partial', paid_on: null })],
      payouts: [],
    });
    expect(f.in).toBe(1500 + 500);
  });

  it('another currency is counted apart, never added', () => {
    const f = flowOf({
      gigs: [gig({}), gig({ id: 'lyon', title: 'Festival Lyon', currency: 'EUR', fee: 900, deposit_paid: false, deposit_amount: null, paid_on: '2026-08-02' })],
      typed: [typed('train', { eventId: 'lyon', category: 'TRAVEL', amount: 120, currency: 'EUR' })],
    });
    expect(f).toMatchObject({ in: 2000, out: 550 });
    expect(f.others).toEqual([{ currency: 'EUR', in: 900, out: 120, left: 780, sent: 0 }]);
  });

  it('cents add up', () => {
    expect(flowOf({ payouts: [pay('a', 'A', 0.1), pay('b', 'B', 0.2)], typed: [typed('x', { amount: 0.3 })] }).out).toBe(0.6);
  });
});

describe('typed by hand and already on a gig', () => {
  it('typed on the gig, same amount: once, and it says which payment', () => {
    const f = flowOf({ typed: [typed('t', { eventId: 'wedding', date: '2026-12-01' })] });
    expect(f.out).toBe(550);
    expect(f.once).toEqual({ t: { gig: 'Hudson Valley Wedding', musician: 'Marta C.', date: '2026-10-14' } });
  });

  it('on no gig, same amount, within 14 days, one payment it could be: once', () => {
    expect(flowOf({ typed: [typed('t', { date: '2026-10-28' })] })).toMatchObject({ out: 550, once: { t: { musician: 'Marta C.' } }, check: [] });
    expect(flowOf({ typed: [typed('t', { date: '2026-10-29' })] })).toMatchObject({ out: 800, once: {}, check: [] });
  });

  it('a deposit typed as income is the client’s payment', () => {
    const f = flowOf({ typed: [typed('t', { type: 'income', category: 'GIG', amount: 500, date: '2026-09-03' })] });
    expect(f).toMatchObject({ in: 2000, once: { t: { gig: 'Hudson Valley Wedding', musician: null, date: '2026-09-01' } } });
  });

  it('two musicians paid the same: it can’t tell, so it adds it and asks to check', () => {
    const f = flowOf({ payouts: [pay('leo', 'Leo M.', 250), pay('marta', 'Marta C.', 250)], typed: [typed('t')] });
    expect(f).toMatchObject({ out: 750, once: {} });
    expect(f.check).toEqual([{ id: 't', title: 't', date: '2026-10-15', amount: 250, type: 'expense', currency: null }]);
  });

  it('one recorded payment never cancels two typed entries', () => {
    for (const eventId of [null, 'wedding']) {
      const f = flowOf({ typed: [typed('far', { eventId, date: '2026-10-20' }), typed('near', { eventId, date: '2026-10-14' })] });
      expect(f.out).toBe(800);
      expect(Object.keys(f.once)).toEqual(['near']);
      expect(f.check.map((c) => c.id)).toEqual(['far']);
    }
  });

  it('one typed on the gig takes its payment before one on no gig', () => {
    const f = flowOf({ typed: [typed('loose', { date: '2026-10-14' }), typed('onGig', { eventId: 'wedding', date: '2026-10-20' })] });
    expect(Object.keys(f.once)).toEqual(['onGig']);
    expect(f.check.map((c) => c.id)).toEqual(['loose']);
  });

  it('a different thing with the same amount is never taken for a payment', () => {
    const f = flowOf({
      typed: [typed('van', { eventId: 'wedding', category: 'RENTAL' }), typed('studio', { category: 'studio' }), typed('shirts', { type: 'income', category: 'MERCHANDISE', amount: 500, date: '2026-09-01' })],
    });
    expect(f).toMatchObject({ in: 2500, out: 1050, once: {}, check: [] });
  });

  it('the category an expense starts with was not chosen: a pay with it is added, and to check', () => {
    const f = flowOf({ typed: [typed('marta-pay', { category: 'EQUIPMENT' }), typed('strings', { category: 'EQUIPMENT', amount: 45 })] });
    expect(f).toMatchObject({ out: 550 + 250 + 45, once: {} });
    expect(f.check.map((c) => c.id)).toEqual(['marta-pay']);
    // On the gig the category is picked: gear is gear.
    expect(flowOf({ typed: [typed('amp', { category: 'EQUIPMENT', eventId: 'wedding' })] })).toMatchObject({ out: 800, once: {}, check: [] });
  });

  it('a gig’s expense starts as a trip: a pay typed there with it is added, and to check, whatever the day', () => {
    const f = flowOf({ typed: [typed('marta-pay', { category: 'TRAVEL', eventId: 'wedding', date: '2026-12-20' }), typed('gas', { category: 'TRAVEL', eventId: 'wedding', amount: 60 })] });
    expect(f).toMatchObject({ out: 550 + 250 + 60, once: {} });
    expect(f.check.map((c) => c.id)).toEqual(['marta-pay']);
    // On no gig a trip was picked.
    expect(flowOf({ typed: [typed('gas', { category: 'TRAVEL' })] }).check).toEqual([]);
  });

  it('an entry with the first category never takes the payment from one that says "other"', () => {
    const f = flowOf({ typed: [typed('a-gear', { category: 'EQUIPMENT', date: '2026-10-14' }), typed('b-pay', { date: '2026-10-16' })] });
    expect(Object.keys(f.once)).toEqual(['b-pay']);
    expect(f.check.map((c) => c.id)).toEqual(['a-gear']);
    expect(f.out).toBe(800);
  });

  it('the direction and the currency must match', () => {
    const f = flowOf({
      gigs: [gig({ currency: 'EUR' })],
      typed: [typed('usd'), typed('in', { type: 'income', amount: 250 })],
    });
    expect(f.once).toEqual({});
    expect(f).toMatchObject({ in: 250, out: 250 });
  });

  it('a payment of December typed in January counts in December only', () => {
    const f = flowOf({ gigs: [gig({ event_date: '2025-12-20', deposit_paid: false, paid_on: '2025-12-30' })], payouts: [], typed: [typed('t', { type: 'income', amount: 2000, date: '2026-01-04' })] });
    expect(f).toMatchObject({ in: 0, months: { '2025-12': { in: 2000 } } });
  });

  it('Analytics’ expected profit doesn’t take the musician’s pay twice either', () => {
    const rows = make({ typed: [typed('t'), typed('room', { category: 'STUDIO', amount: 320 })] });
    const flow = moneyFlow(rows, { year: 2026, currency: 'USD' });
    const o = moneyOverview(withoutTwice(rows, flow), { year: 2026, today: '2026-12-01', currency: 'USD' });
    expect(o.totals).toMatchObject({ booked: 2000, musicians: 550, expenses: 320, net: 1130 });
  });
});
