/** 352 in the demo: the rules the e2e suite runs on. Made-up client (New York). */
import { describe, it, expect } from 'vitest';
import { demoQuoteChangeRpc, demoQuoteHasMoney } from '../demoQuoteChange';
import type { Row } from '../seed';

const page = { total: 3500, subtotal: 3500, net: 3500, vat: 0, discount: 0, deposit: { amount: 1050 } };
const more = { ...page, total: 4000, subtotal: 4000, net: 4000, deposit: { amount: 1200 } };
const setup = (gig: Row = {}) => {
  const db: Record<string, Row[]> = {
    quotes: [{ id: 'q1', band_id: 'b1', status: 'accepted', total: 3500, base_fee: 3500, currency: 'USD', event_time_end: '23:00', converted_to_event_id: 'e1', client_name: 'Nora Patel', updated_at: '2026-11-16T15:00:00Z' }],
    quote_links: [{ id: 'l1', quote_id: 'q1', token: 'tok', status: 'accepted', version: 1, accepted_version: 1, snapshot: page, accepted_snapshot: page }],
    quote_activity: [],
    events: [{ id: 'e1', band_id: 'b1', quote_id: 'q1', status: 'confirmed', fee: 3500, end_time: '23:00', deposit_paid: true, deposit_amount: 1050, payment_status: 'partial', ...gig }],
  };
  let n = 0;
  const ctx = {
    table: (t: string) => (db[t] ??= []), persist: () => {}, uuid: () => `id${++n}`, uid: 'me', isAdmin: (b: string) => b === 'b1', paid: () => {},
    publish: (a: Row) => Object.assign(db.quote_links[0], { snapshot: a.p_snapshot, version: db.quote_links[0].version + 1 }),
  };
  const call = (fn: string, args: Row) => demoQuoteChangeRpc(fn, args, ctx);
  const ask = (extra: Row = {}) => call('bw_quote_change_ask', { p_quote_id: 'q1', p_patch: { base_fee: 4000, event_time_end: '23:59' }, p_lineup: null, p_snapshot: more, p_lang: 'en', p_current: page, p_said: false, p_read_at: null, ...extra });
  return { db, call, ask };
};

describe('demo 352: a change of an accepted quote', () => {
  it('asked: the quote, its gig and the money stay; yes: same quote, same gig, the deposit counted', () => {
    const { db, call, ask } = setup();
    expect(ask().data).toMatchObject({ version: 2, done: false });
    expect(db.quotes[0].total).toBe(3500);
    expect(db.events[0].fee).toBe(3500);
    expect(db.quote_links[0].accepted_snapshot).toBe(page);
    expect(call('bw_quote_change_settle', { p_quote_id: 'q1', p_action: 'accept', p_version: 2 }).data).toEqual({ done: true, reason: null });
    expect(db.quotes[0]).toMatchObject({ status: 'accepted', total: 4000, deposit_amount: 1200 });
    expect(db.events).toHaveLength(1);
    expect(db.events[0]).toMatchObject({ id: 'e1', fee: 4000, end_time: '23:59', deposit_paid: true, deposit_amount: 1050 });
    expect(db.quote_links[0].change.status).toBe('accepted');
  });
  it('accepted with no page kept: what the app reads as accepted is, as on the server, not a link that has only a title', () => {
    const { db, ask } = setup();
    Object.assign(db.quote_links[0], { snapshot: { title: 'Hudson Valley Wedding' }, accepted_snapshot: undefined });
    ask();
    expect(db.quote_links[0]).toMatchObject({ accepted_snapshot: page, accepted_version: 1, change: { version: 2 } });
  });
  it('no: nothing moved, and an answer already given changes nothing', () => {
    const { db, call, ask } = setup();
    ask();
    call('bw_quote_change_settle', { p_quote_id: 'q1', p_action: 'decline', p_version: 2 });
    expect(db.quotes[0].total).toBe(3500);
    expect(db.quote_links[0]).toMatchObject({ snapshot: page, change: { status: 'declined' } });
    expect(call('bw_quote_change_settle', { p_quote_id: 'q1', p_action: 'accept', p_version: 2 }).data).toEqual({ done: false, reason: 'changed' });
  });
  it.each([
    ['a canceled gig', { status: 'cancelled' }, 'BWQ32'],
    ['paid in full, another price', { payment_status: 'paid' }, 'BWQ35'],
  ])('%s: not asked', (_n, gig, code) => expect(setup(gig).ask().error?.code).toBe(code));
  it('read before someone else saved: not asked', () => expect(setup().ask({ p_read_at: '2026-11-16T14:00:00Z' }).error?.code).toBe('BWQ36'));

  it('a copy takes the first one’s place: one gig, its deposit, the first archived with its link off', () => {
    const { db, call } = setup();
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 4000, currency: 'USD', converted_to_event_id: 'e2', client_name: 'Nora Patel' });
    db.events.push({ id: 'e2', band_id: 'b1', quote_id: 'q2', status: 'confirmed', fee: 4000 });
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toEqual({ done: true, event_id: 'e1' });
    expect(db.events.map((e) => [e.id, e.quote_id, e.fee, e.deposit_amount])).toEqual([['e1', 'q2', 4000, 1050]]);
    expect(db.quotes[0]).toMatchObject({ status: 'archived', converted_to_event_id: null });
    expect(db.quote_links[0].revoked_at).toBeTruthy();
  });
  it('money on both gigs: never put together by a guess', () => {
    const { db, call } = setup();
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 4000, converted_to_event_id: 'e2' });
    db.events.push({ id: 'e2', band_id: 'b1', quote_id: 'q2', status: 'confirmed', deposit_paid: true });
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toEqual({ done: false, reason: 'money_on_both' });
    expect(db.events).toHaveLength(2);
  });
  it('F8: a quote has money while its gig does; given back, it hasn’t', () => {
    const { db } = setup();
    const t = (n: string) => db[n] ?? [];
    expect(demoQuoteHasMoney(t, db.quotes[0])).toBe(true);
    db.events[0].kept_amount = 0;
    expect(demoQuoteHasMoney(t, db.quotes[0])).toBe(false);
  });
});
