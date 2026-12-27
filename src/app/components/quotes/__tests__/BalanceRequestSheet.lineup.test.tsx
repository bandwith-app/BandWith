/**
 * Review 4 M1/M2: the deposit step embedded in the balance sheet closes on a
 * confirmed (or already played) gig, but never on a lineup error: that message
 * would vanish with the step.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ record: vi.fn(), confirm: vi.fn(), gig: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/services/acceptedVersion', () => ({ acceptedView: async () => ({ patch: {}, apart: [] }) }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn() }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ currency: 'USD', stripe_payment_link: '', bank_account_holder: '', bank_iban: '' })),
}));
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  recordQuoteDeposit: mocks.record,
  gigFromAcceptedQuote: mocks.confirm,
}));
const link = {
  quote_id: 'q-1', token: 'a'.repeat(64), lang: 'en', status: 'accepted', version: 1, version_at: null, pdf_url: null, pdf_version: null,
  sent_at: '2027-04-01T10:00:00Z', first_viewed_at: null, responded_at: null, accepted_name: 'Jordan Lee', accepted_version: 1,
  decline_reason: null, revoked_at: null, balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
};
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: vi.fn(async () => ({ data: { link, activity: [] }, error: null })),
  getBalanceGig: mocks.gig,
}));
vi.setConfig({ testTimeout: 60_000 });

import { BalanceRequestSheet } from '../BalanceRequestSheet';
import { clearQuoteConfirmFailed } from '@/lib/quoteConfirmFailures';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0009', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example',
  currency: 'USD', total: 3000, subtotal: 3000, baseFee: 3000, depositRequired: true, depositPercentage: 30, eventDate: '2099-06-12', eventName: 'Rooftop wedding',
  musicians: [], customItems: [],
} as any;

const markReceived = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Mark deposit received' }));
  await screen.findByText('Amount received');
  const buttons = screen.getAllByRole('button', { name: /Mark deposit received$/ });
  fireEvent.click(buttons[buttons.length - 1]);
};
const LINEUP = 'Deposit recorded. The gig was created, but its lineup was not added: add the musicians in the gig.';

beforeEach(() => {
  mocks.record.mockReset();
  mocks.confirm.mockReset();
  mocks.gig.mockReset();
  mocks.gig.mockResolvedValue({
    data: { id: 'evt-1', status: 'tentative', currency: 'USD', event_date: '2099-06-12', fee: 3000, deposit_amount: null, deposit_paid: false, payment_status: 'pending' },
    error: null,
  });
  clearQuoteConfirmFailed(quote.id);
  mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
  
});
afterEach(cleanup);

const render_ = () => render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);

describe('BalanceRequestSheet · when the embedded deposit step closes', () => {
  it('a confirmed gig closes the step', async () => {
    mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: true, created: false }, error: null });
    render_();
    await markReceived();
    await waitFor(() => expect(screen.queryByText('Amount received')).toBeNull());
  });

  it('a gig already played (server says not confirmed) closes the step too', async () => {
    mocks.gig.mockResolvedValue({
      data: { id: 'evt-1', status: 'completed', currency: 'USD', event_date: '2026-01-12', fee: 3000, deposit_amount: null, deposit_paid: false, payment_status: 'pending' },
      error: null,
    });
    render_();
    await markReceived();
    await waitFor(() => expect(screen.queryByText('Amount received')).toBeNull());
  });

  it('a confirmed gig with a lineup error keeps the step open, with the message', async () => {
    mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: true, created: true, lineupError: true }, error: null });
    render_();
    await markReceived();
    expect(await screen.findByText(LINEUP)).toBeTruthy();
    expect(screen.getByText(/The client’s page says the deposit was received/)).toBeTruthy();
  });

  it('Try again that confirms the gig but not its lineup keeps the step open, with the message', async () => {
    mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
    mocks.confirm.mockResolvedValue({ data: { eventId: 'evt-1', created: true, confirmed: true, lineupError: true }, error: null });
    render_();
    await markReceived();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(LINEUP)).toBeTruthy();
  });
});
