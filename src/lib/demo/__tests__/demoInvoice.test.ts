/**
 * Plan F5: the demo client answers bw_quote_invoice_assign (211) like the
 * database: the band's own series, once per quote, admins only; and the
 * number on a published balance is the one given.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

describe('demo client: invoice numbers (211)', () => {
  let c: any;
  let wedding: string;
  let gala: string;
  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    wedding = (await c.from('quotes').select('id').eq('event_name', 'Hudson Valley Wedding').single()).data.id;
    gala = (await c.from('quotes').select('id').eq('event_name', 'Year-end gala').single()).data.id;
  });
  const assign = (q: string, day: string | null = '2026-12-01') => c.rpc('bw_quote_invoice_assign', { p_quote_id: q, p_issued_on: day });

  it('gives the first number of the year, and the same one when asked again', async () => {
    expect((await assign(wedding)).data).toEqual({ year: 2026, seq: 1, issued_on: '2026-12-01' });
    expect((await assign(wedding, '2026-12-09')).data).toEqual({ year: 2026, seq: 1, issued_on: '2026-12-01' });
  });

  it('a quote that is not accepted gets no number', async () => {
    const res = await assign(gala);
    expect(res.data).toBeNull();
    expect(res.error?.message).toMatch(/not accepted/);
  });

  it('privacy: a member of the band is refused', async () => {
    const me = (await c.from('band_members').select('id').eq('user_id', DEMO_USER.id).limit(1)).data[0];
    await c.from('band_members').update({ role: 'member' }).eq('id', me.id);
    const res = await assign(wedding);
    // The demo keeps its data in memory across tests: give the role back.
    await c.from('band_members').update({ role: 'admin' }).eq('id', me.id);
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe('42501');
  });

  it('a balance the client already has gets its number in place, without a new version', async () => {
    const sent = { v: 1, currency: 'USD', amount: 2640, amountLabel: '$2,640.00', cash: 'Cash' };
    const links = (await c.from('quote_links').select('id, balance_version').eq('quote_id', wedding).single()).data;
    await c.from('quote_links').update({ balance: sent, balance_sent: sent, balance_sent_at: new Date().toISOString(), balance_version: 3, invoice_year: null, invoice_seq: null, invoice_issued_on: null }).eq('id', links.id);
    const res = await c.rpc('bw_quote_invoice_assign', { p_quote_id: wedding, p_issued_on: '2026-12-03', p_invoice: { payer: { name: 'Emma Parker' } } });
    expect(res.error).toBeNull();
    const link = (await c.from('quote_links').select('balance, balance_sent, balance_version').eq('quote_id', wedding).single()).data;
    expect(link.balance_sent.invoice).toEqual({ payer: { name: 'Emma Parker' }, year: 2026, seq: res.data.seq, issuedOn: '2026-12-03' });
    expect(link.balance.invoice).toEqual(link.balance_sent.invoice);
    expect(link.balance_version).toBe(3);
    // Numbers follow the calendar: the gala cannot be dated before it.
    await c.from('quotes').update({ status: 'accepted' }).eq('id', gala);
    const early = await assign(gala, '2026-12-01');
    await c.from('quotes').update({ status: 'negotiating' }).eq('id', gala);
    expect(early.data).toBeNull();
    expect(early.error?.message).toMatch(/BW_INVOICE_DATE_ORDER/);
  });

  it('the published balance carries the number given, not one the app made up', async () => {
    // The demo keeps its data in memory across tests: the number is the one the wedding has by now.
    const given = (await assign(wedding)).data;
    const balance = { v: 1, currency: 'USD', amount: 2600, amountLabel: '$2,600.00', cash: 'Cash', invoice: { year: 2031, seq: 99, issuedOn: '2031-01-01', payer: { name: 'Emma Parker' } } };
    expect((await c.rpc('bw_quote_balance_publish', { p_quote_id: wedding, p_balance: balance })).error).toBeNull();
    const link = (await c.from('quote_links').select('balance').eq('quote_id', wedding).single()).data;
    expect(link.balance.invoice).toEqual({ year: given.year, seq: given.seq, issuedOn: given.issued_on, payer: { name: 'Emma Parker' } });
    expect(given.year).not.toBe(2031);
  });
});
