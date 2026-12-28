/** 352 in the demo: the rules the e2e suite runs on. Made-up client (New York). */
import { describe, it, expect } from 'vitest';
import { demoQuoteChangeRpc, demoQuoteHasMoney } from '../demoQuoteChange';
import type { Row } from '../seed';
import { createDemoClient } from '../demoClient';
import { todayLocal } from '@/lib/dates';

const page = { total: 3500, subtotal: 3500, net: 3500, vat: 0, discount: 0, deposit: { amount: 1050 } };
const more = { ...page, total: 4000, subtotal: 4000, net: 4000, deposit: { amount: 1200 } };
const setup = (gig: Row = {}) => {
  const db: Record<string, Row[]> = {
    quotes: [{ id: 'q1', band_id: 'b1', status: 'accepted', total: 3500, base_fee: 3500, currency: 'USD', event_date: '2027-01-16', event_time_end: '23:00', converted_to_event_id: 'e1', client_name: 'Nora Patel', updated_at: '2026-11-16T15:00:00Z' }],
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

// The list read `change->>status`, which the demo gave back empty: the row went on saying "Deposit received".
it('F5: a key of a JSON column is read as PostgREST reads it', async () => {
  const c = createDemoClient() as any;
  const { data } = await c.from('quote_links').select('id, title:snapshot->>title, snapshot');
  expect(data.length).toBeGreaterThan(0);
  for (const row of data) expect(row.title).toBe(row.snapshot?.title ?? null);
  expect(data.some((r: Row) => r.title)).toBe(true);
});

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
    ['less than what came in', { deposit_amount: 4100 }, 'BWQ37'],
  ])('%s: not asked', (_n, gig, code) => expect(setup(gig).ask().error?.code).toBe(code));
  it.each([
    ['the gig has the quote’s name: it follows', 'Patel wedding', 'Patel & Ruiz wedding'],
    ['a name the band gave it: it stays', 'Rooftop night', 'Rooftop night'],
  ])('the quote’s new name, %s', (_n, title, want) => {
    const { db, ask } = setup({ title });
    db.quotes[0].event_name = 'Patel wedding';
    ask({ p_patch: { event_name: 'Patel & Ruiz wedding' }, p_snapshot: { ...page, title: 'Patel & Ruiz wedding' }, p_said: true });
    expect(db.events[0].title).toBe(want);
  });
  // The review: $500 typed as "Other payments" when the balance was asked is written only on that balance.
  const paidMore = (over: Row = {}) => ({ balance_sent: { v: 1, currency: 'USD', total: 3500, received: [], other: 500, amount: 1950, amountLabel: '$1,950', pdfUrl: 'x' }, balance_sent_at: '2026-12-20T15:00:00Z', balance_send_pending: { v: 1 }, ...over });
  it('a yes to another price keeps what was paid besides the deposit, and the balance is to be asked again', () => {
    const { db, ask } = setup();
    Object.assign(db.quote_links[0], paidMore(), { pdf_url: 'asks', pdf_version: 1 });
    ask({ p_said: true });
    expect(db.quote_links[0]).toMatchObject({ balance_sent: { total: 4000, other: 500, amount: 2450, amountLabel: '' }, balance_sent_at: null, balance_send_pending: null, pdf_url: null, accepted_pdf_url: null });
    expect(db.quote_links[0].balance_sent).not.toHaveProperty('pdfUrl');
  });
  it('less than the deposit and the other payments together: not asked; the balance paid: another price neither', () => {
    const low = setup();
    Object.assign(low.db.quote_links[0], paidMore());
    expect(low.ask({ p_snapshot: { ...page, total: 1500 } }).error?.code).toBe('BWQ37');
    const paid = setup();
    Object.assign(paid.db.quote_links[0], paidMore({ balance_paid_at: '2026-12-22T15:00:00Z' }));
    expect(paid.ask().error?.code).toBe('BWQ35');
  });
  it('a copy takes the first one’s place: the other payments go with it, to be asked at its price', () => {
    const { db, call } = setup();
    Object.assign(db.quote_links[0], paidMore());
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 4000, currency: 'USD', event_date: '2027-01-16', converted_to_event_id: null, client_name: 'Nora Patel' });
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toMatchObject({ done: true });
    expect(db.quote_links.find((l) => l.quote_id === 'q2')).toMatchObject({ balance_sent: { total: 4000, other: 500, amount: 2450 }, balance_sent_at: null });
  });
  it('a copy at the same price: the balance they were asked goes on as asked, with the day of the other payment', () => {
    const { db, call } = setup();
    Object.assign(db.quote_links[0], paidMore());
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 3500, currency: 'USD', event_date: '2027-01-16', converted_to_event_id: null, client_name: 'Nora Patel' });
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toMatchObject({ done: true });
    expect(db.quote_links.find((l) => l.quote_id === 'q2')).toMatchObject({ balance_sent: { total: 3500, other: 500, amount: 1950, otherOn: '2026-12-20' }, balance_sent_at: '2026-12-20T15:00:00Z' });
  });
  it('no: the PDF of what they accepted is there again', () => {
    const { db, call, ask } = setup();
    Object.assign(db.quote_links[0], { pdf_url: 'accepted.pdf', pdf_version: 1 });
    ask();
    Object.assign(db.quote_links[0], { pdf_url: 'asks.pdf', pdf_version: 2 });
    call('bw_quote_change_settle', { p_quote_id: 'q1', p_action: 'decline', p_version: 2 });
    expect(db.quote_links[0]).toMatchObject({ pdf_url: 'accepted.pdf', pdf_version: 2 });
  });
  it('read before someone else saved: not asked', () => expect(setup().ask({ p_read_at: '2026-11-16T14:00:00Z' }).error?.code).toBe('BWQ36'));

  it('a copy takes the first one’s place: one gig, its deposit, the first archived with its link off', () => {
    const { db, call } = setup();
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 4000, currency: 'USD', event_date: '2027-01-16', converted_to_event_id: 'e2', client_name: 'Nora Patel' });
    db.events.push({ id: 'e2', band_id: 'b1', quote_id: 'q2', status: 'confirmed', fee: 4000 });
    db.event_members = [{ id: 'm1', event_id: 'e1', user_id: 'sam', status: 'pending' }, { id: 'm2', event_id: 'e2', user_id: 'sam', status: 'confirmed', responded_at: '2026-11-16T15:00:00Z' }, { id: 'm3', event_id: 'e2', user_id: 'leo', status: 'pending' }];
    db.deputy_requests = [{ id: 'd1', event_id: 'e2', status: 'available' }];
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toEqual({ done: true, event_id: 'e1' });
    expect(db.events.map((e) => [e.id, e.quote_id, e.fee, e.deposit_amount])).toEqual([['e1', 'q2', 4000, 1050]]);
    expect(db.quotes[0]).toMatchObject({ status: 'archived', converted_to_event_id: null });
    expect(db.quote_links[0].revoked_at).toBeTruthy();
    expect(db.event_members.map((m) => [m.event_id, m.user_id, m.status])).toEqual([['e1', 'sam', 'confirmed'], ['e1', 'leo', 'pending']]);
    expect(db.deputy_requests[0].event_id).toBe('e1');
  });
  it('F4: "(copy)" is left nowhere: the quote, its gig, the client’s page; the PDF drawn with it goes', () => {
    const { db, call } = setup({ title: 'Patel Anniversary' });
    db.quotes[0].event_name = 'Patel Anniversary';
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 3500, currency: 'USD', event_date: '2027-01-16', converted_to_event_id: null, client_name: 'Nora Patel', event_name: 'Patel Anniversary (copia)' });
    db.quote_links.push({ id: 'l2', quote_id: 'q2', status: 'accepted', version: 1, snapshot: { ...page, title: 'Patel Anniversary (copia)' }, accepted_snapshot: { ...page, title: 'Patel Anniversary (copia)' }, pdf_url: 'x' });
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toMatchObject({ done: true });
    expect(db.events[0].title).toBe('Patel Anniversary');
    expect(JSON.stringify([db.quotes, db.quote_links, db.events])).not.toContain('(copia)');
    expect(db.quote_links[1].pdf_url).toBeNull();
  });
  it.each([
    ['money only on the copy’s gig', { deposit_paid: false, payment_status: 'pending' }, {}, { deposit_paid: true }, {}, 'money_on_copy'],
    ['another day', {}, { event_date: '2027-01-17' }, {}, {}, 'not_same'],
    ['another client', {}, { client_name: 'Emma Carter' }, {}, {}, 'not_same'],
    ['another currency', {}, { currency: 'EUR' }, {}, {}, 'other_currency'],
    ['a fee paid on the copy’s gig', {}, {}, {}, { event_members: [{ id: 'm', event_id: 'e2', user_id: 'sam', paid_at: '2026-11-16' }] }, 'fee_paid_on_copy'],
    ['messages in its chat', {}, {}, {}, { chats: [{ id: 'c', event_id: 'e2' }], messages: [{ id: 'x', chat_id: 'c', sender_id: 'sam' }] }, 'chat_on_copy'],
  ] as [string, Row, Row, Row, Record<string, Row[]>, string][])('%s: refused, with its reason', (_n, first, quote, gig, more2, reason) => {
    const { db, call } = setup(first);
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 4000, currency: 'USD', event_date: '2027-01-16', converted_to_event_id: 'e2', client_name: 'Nora Patel', ...quote });
    db.events.push({ id: 'e2', band_id: 'b1', quote_id: 'q2', status: 'confirmed', ...gig });
    Object.assign(db, more2);
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toEqual({ done: false, reason });
    expect(db.quotes[0].status).toBe('accepted');
  });
  it('the first one’s gig deleted: its deposit is on the gig there is', () => {
    const { db, call } = setup();
    db.events.splice(0, 1, { id: 'e2', band_id: 'b1', quote_id: 'q2', status: 'confirmed' });
    Object.assign(db.quote_links[0], { deposit_received_amount: 1050, deposit_received_currency: 'USD' });
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 4000, currency: 'USD', event_date: '2027-01-16', converted_to_event_id: 'e2', client_name: 'Nora Patel' });
    expect(call('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }).data).toEqual({ done: true, event_id: 'e2' });
    expect(db.events[0]).toMatchObject({ deposit_paid: true, deposit_amount: 1050, payment_status: 'partial' });
  });
  it('money on both gigs: never put together by a guess', () => {
    const { db, call } = setup();
    db.quotes.push({ id: 'q2', band_id: 'b1', status: 'accepted', total: 4000, currency: 'USD', event_date: '2027-01-16', client_name: 'Nora Patel', converted_to_event_id: 'e2' });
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

// 4-V, V1: the client was asked for the balance by the old day of the gig. The same cases as on the server
// (supabase/tests/change_accepted_quote, 10a).
describe('the day to pay the balance by goes with the gig', () => {
  const FAR = '2099-06-12';
  const CASES: [string, string, string, string][] = [
    ['the gig’s own day', FAR, '2099-06-19', '2099-06-19'],
    ['the gig’s own day, sooner', FAR, '2099-05-29', '2099-05-29'],
    ['7 days after the gig', '2099-06-19', '2099-06-20', '2099-06-27'],
    ['14 days after the gig', '2099-06-26', '2099-06-20', '2099-07-04'],
    ['a day picked by hand', '2099-06-01', '2099-06-19', '2099-06-01'],
    ['a day picked by hand, now after the gig', '2099-06-01', '2099-05-29', '2099-05-29'],
    ['a day picked after the gig', '2099-06-15', '2099-06-19', '2099-06-15'],
    ['a new day already past', FAR, '2020-01-10', todayLocal()],
  ];
  const start = (due: string, over: Row = {}) => {
    const w = setup();
    const sent = { v: 1, currency: 'USD', total: 3500, received: [], other: 0, amount: 2450, dueDate: due, pdfUrl: 'x' };
    w.db.quotes[0].event_date = w.db.events[0].event_date = FAR;
    Object.assign(w.db.quote_links[0], { balance: sent, balance_sent: { ...sent }, balance_sent_at: '2026-12-20T15:00:00Z', ...over });
    return w;
  };
  const move = (w: ReturnType<typeof setup>, to: string) => w.ask({ p_patch: { event_date: to }, p_snapshot: { ...page, date: to }, p_said: true });
  it.each(CASES)('%s', async (_n, due, to, want) => {
    const w = start(due);
    expect(move(w, to).error).toBeUndefined();
    const l = w.db.quote_links[0];
    expect([l.balance.dueDate, l.balance_sent.dueDate, 'pdfUrl' in l.balance_sent]).toEqual([want, want, want === due]);
    // Moved from the gig's own page: a write on the gig, no change of the quote.
    const c = createDemoClient() as any;
    const { data: [q] } = await c.from('quotes').select('*').not('converted_to_event_id', 'is', null).limit(1);
    const made = `q-${due}-${to}`;
    await c.from('events').insert({ id: `e-${made}`, band_id: q.band_id, title: 'Patel wedding', event_type: 'gig', status: 'confirmed', event_date: FAR, quote_id: made });
    await c.from('quotes').insert({ id: made, band_id: q.band_id, status: 'accepted', event_date: FAR, converted_to_event_id: `e-${made}` });
    await c.from('quote_links').insert({ id: `l-${made}`, quote_id: made, band_id: q.band_id, balance: { dueDate: due }, balance_sent: { dueDate: due }, balance_sent_at: '2026-12-20T15:00:00Z' });
    await c.from('events').update({ event_date: to }).eq('id', `e-${made}`);
    const { data: [link] } = await c.from('quote_links').select('*').eq('quote_id', made);
    expect([link.balance.dueDate, link.balance_sent.dueDate]).toEqual([want, want]);
  });
  it.each([['the balance paid', { balance_paid_at: '2026-12-22T15:00:00Z' }, {}], ['the gig paid', {}, { payment_status: 'paid' }]])('%s: never touched', (_n, link, gig) => {
    const w = start(FAR, link);
    Object.assign(w.db.events[0], gig);
    move(w, '2099-06-19');
    expect([w.db.events[0].event_date, w.db.quote_links[0].balance_sent.dueDate]).toEqual(['2099-06-19', FAR]);
  });
  // 5, L1 and the payment undone: as the server (10a).
  it('moved to a past day and put back, or paid, moved and not paid after all: the day it would have', async () => {
    const c = createDemoClient() as any;
    const { data: [q] } = await c.from('quotes').select('*').not('converted_to_event_id', 'is', null).limit(1);
    const link = async (id: string) => (await c.from('quote_links').select('*').eq('quote_id', id)).data[0];
    for (const [picked, then] of [[FAR, '2099-06-19'], ['2099-06-19', '2099-06-26'], ['2099-06-01', '2099-06-01']]) {
      const id = `back-${picked}`;
      await c.from('events').insert({ id: `e-${id}`, band_id: q.band_id, title: 'Patel wedding', event_type: 'gig', status: 'confirmed', event_date: FAR, quote_id: id });
      await c.from('quotes').insert({ id, band_id: q.band_id, status: 'accepted', event_date: FAR, converted_to_event_id: `e-${id}` });
      await c.from('quote_links').insert({ id: `l-${id}`, quote_id: id, band_id: q.band_id, balance: null, balance_sent: { dueDate: picked, pdfUrl: 'x' }, balance_sent_at: '2026-12-20T15:00:00Z' });
      const to = (event_date: string) => c.from('events').update({ event_date }).eq('id', `e-${id}`);
      await to('2020-01-10');
      expect((await link(id)).balance_sent.dueDate).toBe(todayLocal());
      await to(FAR);
      expect((await link(id)).balance_sent.dueDate).toBe(picked);
      await c.rpc('bw_quote_balance_mark_paid', { p_quote_id: id, p_paid: true });
      await to('2099-06-19');
      expect((await link(id)).balance_sent.dueDate).toBe(picked);
      await c.rpc('bw_quote_balance_mark_paid', { p_quote_id: id, p_paid: false });
      expect((await link(id)).balance_sent.dueDate).toBe(then);
    }
  });
  it('no gig yet: the quote’s day', () => {
    const w = start(FAR);
    w.db.events.length = 0;
    move(w, '2099-06-19');
    expect(w.db.quote_links[0].balance_sent.dueDate).toBe('2099-06-19');
  });
});
