/**
 * Block 7 review L1 (183): back from "Set up payments" the sheet read
 * everything again and lost what the admin had typed (other payments, the
 * note, the ways picked). It now keeps the draft and reads only the band's
 * payment details: a bank account just saved is switched on.
 * Made-up band and client (New York area).
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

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

import { hasUnsavedChanges, runGuarded } from '@/lib/unsavedGuard';
import { BalanceRequestSheet } from '../BalanceRequestSheet';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0007', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example',
  currency: 'USD', total: 3000, subtotal: 3000, baseFee: 3000, depositRequired: false, eventDate: '2099-06-12', eventName: 'Rooftop wedding',
  musicians: [], customItems: [],
} as any;

const noBank = { currency: 'USD', stripe_payment_link: '', bank_account_holder: '', bank_account_number: '' };
const withBank = { ...noBank, bank_region: 'us', bank_account_holder: 'The Night Shift LLC', bank_account_number: '000123456789', bank_routing_number: '021000021' };

/**
 * The caller as EventDetail and QuoteDetailModal are: Pricing closes the sheet, its close opens it
 * again with a new `resume` (review M2). "Edit band details" closes Pricing with nothing coming
 * back; the sheet may then be opened by hand.
 */
const Harness: React.FC = () => {
  const [open, setOpen] = useState(true);
  const [resume, setResume] = useState(0);
  const [inPricing, setInPricing] = useState(false);
  return (
    <>
      <BalanceRequestSheet
        open={open}
        onClose={() => setOpen(false)}
        quote={quote}
        bandId="band-1"
        bandName="The Night Shift"
        resume={resume}
        onOpenPricing={() => {
          setOpen(false);
          setInPricing(true);
        }}
      />
      {inPricing && (
        <>
          <button
            type="button"
            onClick={() => {
              setInPricing(false);
              setResume((n) => n + 1);
              setOpen(true);
            }}
          >
            Close Pricing
          </button>
          <button type="button" onClick={() => setInPricing(false)}>
            Edit band details
          </button>
        </>
      )}
      {!open && !inPricing && (
        <button type="button" onClick={() => setOpen(true)}>
          Open by hand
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
    // Review M2: the client's link is read again too (it may have moved on), once.
    await waitFor(() => expect(mocks.linkState.mock.calls.length).toBe(readsBefore + 1));
  });

  // Review M2: Pricing closed to open "Edit band details" never reopened the sheet, so the
  // return stayed pending and the next open by hand skipped the read: old link, old balance.
  it('Pricing closed without coming back: the next open by hand reads everything fresh', async () => {
    mocks.pricing.mockResolvedValue(noBank);
    mocks.linkState.mockResolvedValue({ data: { link, activity: [] }, error: null });
    render(<Harness />);
    const note = (await screen.findByLabelText('Note to the client (optional)')) as HTMLInputElement;
    fireEvent.change(note, { target: { value: 'Old draft' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Set up payments' })[0]);
    await waitFor(() => expect(screen.queryByLabelText('Note to the client (optional)')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit band details' }));

    // Meanwhile the balance was sent with a note (another admin).
    const balance = { amount: 3000, total: 3000, currency: 'USD', dueDate: '2099-06-12', note: 'Sent by Sam', received: [] };
    const sent = { ...link, balance_version: 1, balance_sent_at: '2027-04-02T10:00:00Z', balance, balance_sent: balance };
    mocks.linkState.mockResolvedValue({ data: { link: sent, activity: [] }, error: null });
    const reads = mocks.linkState.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Open by hand' }));

    await waitFor(() => expect(mocks.linkState.mock.calls.length).toBeGreaterThan(reads));
    await waitFor(() =>
      expect((screen.getByLabelText('Note to the client (optional)') as HTMLInputElement).value).toBe('Sent by Sam'),
    );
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
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open again' }));
    expect(((await screen.findByLabelText('Note to the client (optional)')) as HTMLInputElement).value).toBe('');
  });
});

// A notification closes the gig's sheets on two columns: a note typed here went without a question (12-22).
describe('BalanceRequestSheet: changes not sent yet', () => {
  it('a notification asks first: Keep editing keeps the note, Discard closes the sheet and goes on', async () => {
    mocks.pricing.mockResolvedValue(noBank);
    mocks.linkState.mockResolvedValue({ data: { link, activity: [] }, error: null });
    const onClose = vi.fn();
    const go = vi.fn();
    const kept = vi.fn();
    render(<BalanceRequestSheet open onClose={onClose} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const note = (await screen.findByLabelText('Note to the client (optional)')) as HTMLInputElement;
    expect(hasUnsavedChanges()).toBe(false);
    fireEvent.change(note, { target: { value: 'Pay by the end of the month, please.' } });
    await waitFor(() => expect(hasUnsavedChanges()).toBe(true));

    act(() => runGuarded(go, kept));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(kept).toHaveBeenCalledTimes(1));
    expect(go).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(note.value).toBe('Pay by the end of the month, please.');

    act(() => runGuarded(go, kept));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
  });

  it('put back as it was, nothing is asked', async () => {
    mocks.pricing.mockResolvedValue(noBank);
    mocks.linkState.mockResolvedValue({ data: { link, activity: [] }, error: null });
    render(<BalanceRequestSheet open onClose={vi.fn()} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const note = await screen.findByLabelText('Note to the client (optional)');
    fireEvent.change(note, { target: { value: 'Draft' } });
    await waitFor(() => expect(hasUnsavedChanges()).toBe(true));
    fireEvent.change(note, { target: { value: '' } });
    await waitFor(() => expect(hasUnsavedChanges()).toBe(false));
  });
});
