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
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe('42501');
  });

  it('the published balance carries the number given, not one the app made up', async () => {
    await assign(wedding);
    const balance = { v: 1, currency: 'USD', amount: 2640, amountLabel: '$2,640.00', cash: 'Cash', invoice: { year: 2031, seq: 99, issuedOn: '2031-01-01', payer: { name: 'Emma Parker' } } };
    expect((await c.rpc('bw_quote_balance_publish', { p_quote_id: wedding, p_balance: balance })).error).toBeNull();
    const link = (await c.from('quote_links').select('balance').eq('quote_id', wedding).single()).data;
    expect(link.balance.invoice).toEqual({ year: 2026, seq: 1, issuedOn: '2026-12-01', payer: { name: 'Emma Parker' } });
  });
});
