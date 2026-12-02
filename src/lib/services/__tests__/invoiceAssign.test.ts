/**
 * Plan F5: asking the server for the invoice number of a balance request
 * (bw_quote_invoice_assign, migration 211). A database before 211 has no
 * such function: the balance then goes out without a number.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc, from: vi.fn(), functions: { invoke: vi.fn() } } }));

import { assignQuoteInvoice } from '../quoteLinks';
import { buildClientBalance, planBalance } from '@/lib/quoteBalance';

beforeEach(() => {
  rpc.mockReset();
});

describe('assignQuoteInvoice', () => {
  it('calls the function with the quote and the issue date and reads the number', async () => {
    rpc.mockResolvedValue({ data: { year: 2026, seq: 14, issued_on: '2026-12-01' }, error: null });
    const res = await assignQuoteInvoice('q-1', '2026-12-01');
    expect(rpc).toHaveBeenCalledWith('bw_quote_invoice_assign', { p_quote_id: 'q-1', p_issued_on: '2026-12-01', p_invoice: null });
    expect(res).toEqual({ data: { year: 2026, seq: 14, issuedOn: '2026-12-01' }, error: null });
  });

  it('sends the block the balance will carry (who pays), so a balance the client already has gets its number in place', async () => {
    rpc.mockResolvedValue({ data: { year: 2026, seq: 14, issued_on: '2026-12-01' }, error: null });
    await assignQuoteInvoice('q-1', '2026-12-01', { payer: { name: 'Emma Parker' }, notFiscal: true });
    expect(rpc).toHaveBeenCalledWith('bw_quote_invoice_assign', { p_quote_id: 'q-1', p_issued_on: '2026-12-01', p_invoice: { payer: { name: 'Emma Parker' }, notFiscal: true } });
  });

  it('a local date before the band’s last invoice (another admin, another time zone): asks again and lets the server pick the day', async () => {
    rpc
      .mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'BW_INVOICE_DATE_ORDER: the issue date is before the last invoice of the series (2026-12-02)' } })
      .mockResolvedValueOnce({ data: { year: 2026, seq: 15, issued_on: '2026-12-02' }, error: null });
    const res = await assignQuoteInvoice('q-1', '2026-12-01', { payer: { name: 'Emma Parker' } });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1][1]).toEqual({ p_quote_id: 'q-1', p_issued_on: null, p_invoice: { payer: { name: 'Emma Parker' } } });
    expect(res.data).toEqual({ year: 2026, seq: 15, issuedOn: '2026-12-02' });
  });

  it('a database before 211: no number, no error', async () => {
    for (const error of [{ code: 'PGRST202', message: 'Could not find the function public.bw_quote_invoice_assign' }, { code: '42883', message: 'function does not exist' }]) {
      rpc.mockResolvedValue({ data: null, error });
      expect(await assignQuoteInvoice('q-1')).toEqual({ data: null, error: null });
    }
  });

  it('a refusal (a member, a quote not accepted) is an error', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Not allowed' } });
    const res = await assignQuoteInvoice('q-1');
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe('Not allowed');
  });

  it('an answer that is no number is an error, not a made-up number', async () => {
    rpc.mockResolvedValue({ data: { year: 2026, seq: 0, issued_on: null }, error: null });
    const res = await assignQuoteInvoice('q-1');
    expect(res.data).toBeNull();
    expect(res.error).toBeTruthy();
  });
});

describe('buildClientBalance with an invoice block', () => {
  const facts = {
    total: 4700, currency: 'USD', deposit: 1410, depositReceived: true, otherReceived: 0, quoteAccepted: true, gig: null,
    setup: { bank: false, stripe: false }, ways: ['cash' as const], dueDate: '2026-12-20', today: '2026-12-01',
  };
  const plan = planBalance(facts);

  it('carries the block as given', () => {
    const invoice = { year: 2026, seq: 14, issuedOn: '2026-12-01', payer: { name: 'Emma Parker' } };
    const b = buildClientBalance(plan, facts, {}, 'en', { ref: 'Q-2026-0013', invoice });
    expect(b.invoice).toEqual(invoice);
    expect(b.amount).toBe(3290);
  });

  it('leaves the key out without one, so older balances compare equal', () => {
    expect('invoice' in buildClientBalance(plan, facts, {}, 'en', { ref: 'Q-2026-0013' })).toBe(false);
    expect('invoice' in buildClientBalance(plan, facts, {}, 'en', { ref: 'Q-2026-0013', invoice: {} })).toBe(false);
  });
});
