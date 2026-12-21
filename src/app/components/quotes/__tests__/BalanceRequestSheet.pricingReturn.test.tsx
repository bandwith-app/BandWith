/**
 * Block 7 review L1 (183): back from "Set up payments" the sheet read
 * everything again and lost what the admin had typed (other payments, the
 * note, the ways picked). It now keeps the draft and reads only the band's
 * payment details: a bank account just saved is switched on.
 * Made-up band and client (New York area).
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  pricing: vi.fn(),
  linkState: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn() }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: (id: string) => mocks.pricing(id),
}));
const link = {
  quote_id: 'q-1', token: 'a'.repeat(64), lang: 'en', status: 'accepted', version: 1, version_at: null, pdf_url: null, pdf_version: null,
  sent_at: '2027-04-01T10:00:00Z', first_viewed_at: null, responded_at: null, accepted_name: 'Jordan Lee', accepted_version: 1,
  decline_reason: null, revoked_at: null, balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
};
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: (id: string) => mocks.linkState(id),
  getBalanceGig: vi.fn(async () => ({
    data: { id: 'evt-1', status: 'confirmed', currency: 'USD', event_date: '2099-06-12', fee: 3000, deposit_amount: null, deposit_paid: false, payment_status: 'pending' },
    error: null,
  })),
}));

// Rendering the whole sheet is slow on a loaded machine.
vi.setConfig({ testTimeout: 60_000 });

import { BalanceRequestSheet } from '../BalanceRequestSheet';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0007', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example',
  currency: 'USD', total: 3000, subtotal: 3000, baseFee: 3000, depositRequired: false, eventDate: '2099-06-12', eventName: 'Rooftop wedding',
  musicians: [], customItems: [],
} as any;

const noBank = { currency: 'USD', stripe_payment_link: '', bank_account_holder: '', bank_account_number: '' };
const withBank = { ...noBank, bank_region: 'us', bank_account_holder: 'The Night Shift LLC', bank_account_number: '000123456789', bank_routing_number: '021000021' };

/** The caller as EventDetail and QuoteDetailModal are: Pricing closes the sheet, its close opens it again. */
const Harness: React.FC = () => {
  const [open, setOpen] = useState(true);
  const [inPricing, setInPricing] = useState(false);
  return (
    <>
      <BalanceRequestSheet
        open={open}
        onClose={() => setOpen(false)}
        quote={quote}
        bandId="band-1"
        bandName="The Night Shift"
        onOpenPricing={() => {
          setOpen(false);
          setInPricing(true);
        }}
      />
      {inPricing && (
        <button
          type="button"
          onClick={() => {
            setInPricing(false);
            setOpen(true);
          }}
        >
          Close Pricing
        </button>
      )}
    </>
  );
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('BalanceRequestSheet: back from Pricing (183, review L1)', () => {
  it('keeps what was typed and switches on the bank account just saved', async () => {
    mocks.pricing.mockResolvedValue(noBank);
    mocks.linkState.mockResolvedValue({ data: { link, activity: [] }, error: null });
    render(<Harness />);

    const other = (await screen.findByLabelText('Other payments received')) as HTMLInputElement;
    fireEvent.change(other, { target: { value: '250' } });
    const note = screen.getByLabelText('Note to the client (optional)') as HTMLInputElement;
    fireEvent.change(note, { target: { value: 'Thank you! Pay by the end of the month, please.' } });
    fireEvent.click(screen.getByRole('button', { name: '14 days after' }));
    expect((screen.getByRole('switch', { name: 'Bank transfer' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getAllByRole('button', { name: 'Set up payments' })[0]);
    await waitFor(() => expect(screen.queryByLabelText('Other payments received')).toBeNull());
    const readsBefore = mocks.linkState.mock.calls.length;

    // The admin saves a bank account in Pricing, then closes it.
    mocks.pricing.mockResolvedValue(withBank);
    fireEvent.click(screen.getByRole('button', { name: 'Close Pricing' }));

    await waitFor(() => expect(screen.getByRole('switch', { name: 'Bank transfer' }).getAttribute('aria-checked')).toBe('true'));
    expect((screen.getByLabelText('Other payments received') as HTMLInputElement).value).toBe('250');
    expect((screen.getByLabelText('Note to the client (optional)') as HTMLInputElement).value).toBe(
      'Thank you! Pay by the end of the month, please.',
    );
    expect(screen.getByRole('button', { name: '14 days after' }).getAttribute('aria-pressed')).toBe('true');
    // Cash, on by default with no bank details, stays as the admin left it.
    expect(screen.getByRole('switch', { name: 'Cash' }).getAttribute('aria-checked')).toBe('true');
    // Only the payment details are read again, not the client's link.
    expect(mocks.linkState.mock.calls.length).toBe(readsBefore);
  });

  it('closed the ordinary way, the sheet opens fresh next time', async () => {
    mocks.pricing.mockResolvedValue(noBank);
    mocks.linkState.mockResolvedValue({ data: { link, activity: [] }, error: null });
    const Plain: React.FC = () => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <BalanceRequestSheet open={open} onClose={() => setOpen(false)} quote={quote} bandId="band-1" bandName="The Night Shift" />
          {!open && (
            <button type="button" onClick={() => setOpen(true)}>
              Open again
            </button>
          )}
        </>
      );
    };
    render(<Plain />);
    const note = (await screen.findByLabelText('Note to the client (optional)')) as HTMLInputElement;
    fireEvent.change(note, { target: { value: 'Draft' } });
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Open again' }));
    expect(((await screen.findByLabelText('Note to the client (optional)')) as HTMLInputElement).value).toBe('');
  });
});
