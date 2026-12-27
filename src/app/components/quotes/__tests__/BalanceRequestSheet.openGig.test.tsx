/**
 * Review 3 M-B: the deposit step embedded in the balance sheet shows "Open
 * gig" when the gig could not be confirmed, and it works (it passes the id
 * the deposit step has). Without a way to open it, the message never points
 * at a button that is not there.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ record: vi.fn(), confirm: vi.fn() }));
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
  getBalanceGig: vi.fn(async () => ({
    data: { id: 'evt-1', status: 'tentative', currency: 'USD', event_date: '2099-06-12', fee: 3000, deposit_amount: null, deposit_paid: false, payment_status: 'pending' },
    error: null,
  })),
}));
vi.setConfig({ testTimeout: 60_000 });

import { BalanceRequestSheet } from '../BalanceRequestSheet';
import { getBalanceGig } from '@/lib/services/quoteLinks';
import { clearQuoteConfirmFailed } from '@/lib/quoteConfirmFailures';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0009', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example',
  currency: 'USD', total: 3000, subtotal: 3000, baseFee: 3000, depositRequired: true, depositPercentage: 30, eventDate: '2099-06-12', eventName: 'Rooftop wedding',
  musicians: [], customItems: [],
} as any;

const reachOpenGig = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Mark deposit received' }));
  await screen.findByText('Amount received');
  const buttons = screen.getAllByRole('button', { name: /Mark deposit received$/ });
  fireEvent.click(buttons[buttons.length - 1]);
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
};

beforeEach(() => {
  mocks.record.mockReset();
  mocks.confirm.mockReset();
  clearQuoteConfirmFailed(quote.id);
  mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
  mocks.confirm.mockResolvedValue({ data: { eventId: 'evt-retry', created: true, confirmed: false }, error: null });
});
afterEach(cleanup);

describe('BalanceRequestSheet · the embedded deposit step', () => {
  it('Open gig is there and opens the gig the retry made', async () => {
    const onOpenGig = vi.fn();
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" onOpenGig={onOpenGig} />);
    await reachOpenGig();
    fireEvent.click(await screen.findByRole('button', { name: 'Open gig' }));
    expect(onOpenGig).toHaveBeenCalledWith('evt-retry');
  });

  it('no way to open it: the message does not say "open it"', async () => {
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    await reachOpenGig();
    expect(await screen.findByText('Deposit recorded. The gig was not confirmed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open gig' })).toBeNull();
    expect(screen.queryByText(/open it to see why/)).toBeNull();
  });

  it('a cancelled gig whose deposit still counts: it says so, and Change opens the deposit (review 3)', async () => {
    const at = (deposit_paid: boolean) => ({ data: { id: 'evt-1', status: 'cancelled', currency: 'USD', event_date: '2099-06-12', fee: 3000, deposit_amount: 900, deposit_paid, payment_status: deposit_paid ? 'partial' : 'pending' }, error: null }) as never;
    vi.mocked(getBalanceGig).mockResolvedValue(at(true));
    const { unmount } = render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    expect(await screen.findByText(/The deposit still counts as received: if you gave it back, tap Change/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(await screen.findByRole('button', { name: 'Mark as not received' })).toBeTruthy();
    unmount();
    vi.mocked(getBalanceGig).mockResolvedValue(at(false));
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    expect(await screen.findByText('The gig is canceled: there is no balance to ask.')).toBeTruthy();
  });
});
