/**
 * Plan F5 (decision D6, migration 211): the final balance goes out as a
 * numbered invoice of the band's own series, and shows as a receipt once
 * marked paid. The number comes from the server, once per quote; a database
 * before 211 sends the balance exactly as before.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  publish: vi.fn(),
  preview: vi.fn(),
  markSent: vi.fn(),
  email: vi.fn(),
  undo: vi.fn(),
  open: vi.fn(),
  assign: vi.fn(),
  state: vi.fn(),
  gig: vi.fn(),
  share: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: mocks.open, shareFile: mocks.share }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ currency: 'USD', country: 'US', stripe_payment_link: 'https://buy.stripe.com/test_velvet', bank_account_holder: '', bank_iban: '' })),
}));
const baseLink = {
  quote_id: 'q-1', token: 'a'.repeat(64), lang: 'en', status: 'accepted', version: 1, version_at: null, pdf_url: null, pdf_version: null,
  sent_at: '2026-11-01T10:00:00Z', first_viewed_at: null, responded_at: null, accepted_name: 'Emma Parker', accepted_version: 1,
  decline_reason: null, revoked_at: null, balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
};
const baseGig = { id: 'evt-1', status: 'confirmed', currency: 'USD', event_date: '2099-06-12', fee: 4700, deposit_amount: null, deposit_paid: false, payment_status: 'pending' };
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getBalanceGig: mocks.gig,
  publishQuoteBalance: mocks.publish,
  previewQuoteBalance: mocks.preview,
  markQuoteBalanceSent: mocks.markSent,
  sendQuoteBalanceEmail: mocks.email,
  undoQuoteBalanceSend: mocks.undo,
  assignQuoteInvoice: mocks.assign,
}));

vi.setConfig({ testTimeout: 30_000 });

import { setLocalePref } from '@/lib/i18n';
import { todayLocal } from '@/lib/dates';
import { BalanceRequestSheet } from '../BalanceRequestSheet';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2026-0013', status: 'ACCEPTED', clientName: 'Emma Parker', clientCompany: 'Parker Events LLC', clientEmail: 'emma.parker@example.com',
  currency: 'USD', total: 4700, subtotal: 4700, baseFee: 4700, depositRequired: false, eventDate: '2099-06-12', eventName: 'Hudson Valley Wedding',
  musicians: [], customItems: [],
} as any;
const sentBalance = {
  v: 1, currency: 'USD', total: 4700, received: [], other: 0, amount: 4700, amountLabel: '$4,700', dueDate: '2099-06-12', reference: 'Q-2026-0013 · Balance',
  bank: null, stripeUrl: 'https://buy.stripe.com/test_velvet', cash: null, note: null,
  invoice: { year: 2026, seq: 14, issuedOn: '2026-12-01', payer: { name: 'Emma Parker', company: 'Parker Events LLC', email: 'emma.parker@example.com' } },
};

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.state.mockResolvedValue({ data: { link: baseLink, activity: [] }, error: null });
  mocks.gig.mockResolvedValue({ data: baseGig, error: null });
  mocks.publish.mockResolvedValue({ data: { token: baseLink.token, balance_version: 1, changed: true }, error: null });
  mocks.preview.mockResolvedValue({ data: 'b'.repeat(64), error: null });
  mocks.markSent.mockResolvedValue({ data: 'balance_requested', error: null, pending: true });
  mocks.email.mockResolvedValue({ ok: true });
  mocks.undo.mockResolvedValue({ data: true, error: null });
  mocks.assign.mockResolvedValue({ data: { year: 2026, seq: 14, issuedOn: '2026-12-01' }, error: null });
  mocks.share.mockResolvedValue('downloaded');
});
afterEach(async () => {
  cleanup();
  await act(() => setLocalePref('en'));
});

const open = () => render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="Velvet Static" />);
const sendByEmail = async () => {
  const send = await screen.findByRole('button', { name: /send by email|send a reminder|send the update/i });
  fireEvent.click(send);
  await waitFor(() => expect(mocks.publish).toHaveBeenCalled());
  return mocks.publish.mock.calls[0][1];
};

describe('BalanceRequestSheet: numbered invoice (plan F5)', () => {
  it('the first send asks the server for the number and publishes it with who pays', async () => {
    open();
    expect(await screen.findByTestId('balance-invoice-hint')).toBeTruthy();
    const sent = await sendByEmail();
    expect(mocks.assign).toHaveBeenCalledTimes(1);
    // With the block the balance will carry: a balance the client already has gets its number in place.
    expect(mocks.assign).toHaveBeenCalledWith('q-1', todayLocal(), {
      payer: { name: 'Emma Parker', company: 'Parker Events LLC', email: 'emma.parker@example.com' },
    });
    expect(sent.invoice).toEqual({
      year: 2026,
      seq: 14,
      issuedOn: '2026-12-01',
      payer: { name: 'Emma Parker', company: 'Parker Events LLC', email: 'emma.parker@example.com' },
    });
  });

  it('a balance that has its number keeps it: no new number for a reminder', async () => {
    mocks.state.mockResolvedValue({
      data: { link: { ...baseLink, balance: sentBalance, balance_sent: sentBalance, balance_version: 1, balance_sent_at: '2026-12-01T10:00:00Z' }, activity: [] },
      error: null,
    });
    open();
    const sent = await sendByEmail();
    expect(mocks.assign).not.toHaveBeenCalled();
    expect(sent.invoice).toEqual(sentBalance.invoice);
  });

  it('a database before 211 (no number given) sends the balance as before, without an invoice block', async () => {
    mocks.assign.mockResolvedValue({ data: null, error: null });
    open();
    const sent = await sendByEmail();
    expect('invoice' in sent).toBe(false);
    expect(sent.amount).toBeGreaterThan(0);
  });

  it('the number never blocks a send: a failed call still publishes the balance', async () => {
    mocks.assign.mockRejectedValue(new Error('offline'));
    open();
    const sent = await sendByEmail();
    expect('invoice' in sent).toBe(false);
  });

  it('the preview asks for no number (none is used up by looking)', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: /preview/i }));
    await waitFor(() => expect(mocks.preview).toHaveBeenCalled());
    expect(mocks.assign).not.toHaveBeenCalled();
    const draft = mocks.preview.mock.calls[0][1];
    expect(draft.invoice.payer.name).toBe('Emma Parker');
    expect(draft.invoice.seq).toBeUndefined();
    expect(draft.invoice.issuedOn).toBe(todayLocal());
  });

  it('shows the invoice with its number and issue date, and downloads it as a PDF', async () => {
    mocks.state.mockResolvedValue({
      data: { link: { ...baseLink, balance: sentBalance, balance_sent: sentBalance, balance_version: 1, balance_sent_at: '2026-12-01T10:00:00Z' }, activity: [] },
      error: null,
    });
    open();
    const card = await screen.findByTestId('balance-invoice');
    expect(card.textContent).toContain('Invoice INV-2026-014');
    expect(card.textContent).toMatch(/Issued on .*December 1, 2026|Issued on .*1 December 2026/);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice PDF' }));
    await waitFor(() => expect(mocks.share).toHaveBeenCalled());
    const [blob, name] = mocks.share.mock.calls[0];
    expect(name).toBe('Invoice_INV-2026-014.pdf');
    expect((blob as Blob).type).toBe('application/pdf');
  });

  it('F1: a deposit recorded after it went out is on the invoice, and what is left is less', async () => {
    mocks.state.mockResolvedValue({
      data: { link: { ...baseLink, balance: sentBalance, balance_sent: sentBalance, balance_version: 1, balance_sent_at: '2026-12-01T10:00:00Z', deposit_received_amount: 700 }, activity: [] },
      error: null,
    });
    mocks.gig.mockResolvedValue({ data: { ...baseGig, deposit_paid: true, deposit_amount: 700, payment_status: 'partial' }, error: null });
    open();
    await screen.findByTestId('balance-invoice');
    fireEvent.click(screen.getByRole('button', { name: 'Invoice PDF' }));
    await waitFor(() => expect(mocks.share).toHaveBeenCalled());
    const pdf = await new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsText(mocks.share.mock.calls[0][0] as Blob, 'latin1'); });
    expect(pdf).toContain('Deposit received');
    expect(pdf).toMatch(/\$4,000/);
  });

  it('once paid it is a receipt with the same number', async () => {
    mocks.state.mockResolvedValue({
      data: {
        link: { ...baseLink, balance: sentBalance, balance_sent: sentBalance, balance_version: 1, balance_sent_at: '2026-12-01T10:00:00Z', balance_paid_at: '2026-12-18T15:00:00Z' },
        activity: [],
      },
      error: null,
    });
    mocks.gig.mockResolvedValue({ data: { ...baseGig, payment_status: 'paid' }, error: null });
    open();
    const card = await screen.findByTestId('balance-invoice');
    expect(card.textContent).toContain('Receipt RCPT-2026-014');
    fireEvent.click(screen.getByRole('button', { name: 'Receipt PDF' }));
    await waitFor(() => expect(mocks.share).toHaveBeenCalled());
    expect(mocks.share.mock.calls[0][1]).toBe('Receipt_RCPT-2026-014.pdf');
  });

  it('a balance sent before numbers existed still shows, and says it gets one at the next send', async () => {
    const old = { ...sentBalance, invoice: undefined };
    mocks.state.mockResolvedValue({
      data: { link: { ...baseLink, balance: old, balance_sent: old, balance_version: 1, balance_sent_at: '2026-11-20T10:00:00Z' }, activity: [] },
      error: null,
    });
    open();
    const card = await screen.findByTestId('balance-invoice');
    expect(card.textContent).toContain('Invoice');
    expect(card.textContent).not.toContain('INV-');
    expect(card.textContent).toContain('gets one the next time you send it');
  });
});
