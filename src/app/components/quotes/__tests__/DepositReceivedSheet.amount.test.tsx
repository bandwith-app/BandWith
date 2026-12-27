/**
 * Audit of 383f15b, i18n #2: a German-formatted deposit of €1,250 was
 * recorded as €1.25. The sheet now reads the amount as the user writes it.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ record: vi.fn(), gig: {} as Record<string, unknown>, kept: vi.fn() }));
vi.mock('@/lib/services/gigPayment', () => ({ setKept: mocks.kept }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/services/quoteLinks', () => ({
  getBalanceGig: vi.fn(async () => ({
    data: { id: 'evt-1', status: 'tentative', currency: 'EUR', event_date: '2027-06-12', fee: 3000, deposit_amount: null, deposit_paid: false, payment_status: 'pending', ...mocks.gig },
    error: null,
  })),
}));
vi.mock('@/lib/services/quotes', () => ({ recordQuoteDeposit: mocks.record }));

// Rendering the whole sheet is slow on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

import { setLocalePref } from '@/lib/i18n';
import { DepositReceivedSheet } from '../DepositReceivedSheet';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0007', status: 'ACCEPTED', clientName: 'Jordan Lee', currency: 'EUR',
  total: 3000, depositRequired: true, depositPercentage: 30, eventDate: '2027-06-12',
} as any;

afterEach(async () => {
  cleanup();
  await act(() => setLocalePref('en'));
});

describe('DepositReceivedSheet: the amount as typed', () => {
  it('records 1.250 typed in German as 1250, not 1.25', async () => {
    await act(() => setLocalePref('de'));
    mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: true, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: '1.250' } });
    const button = screen.getAllByRole('button').find((b) => /anzahlung|deposit/i.test(b.getAttribute('aria-label') ?? b.textContent ?? '') && !b.hasAttribute('disabled'));
    expect(button).toBeTruthy();
    fireEvent.click(button!);
    await waitFor(() => expect(mocks.record).toHaveBeenCalled());
    expect(mocks.record.mock.calls[0][1].amount).toBe(1250);
  });

  it('less came in than the deposit on record: that is what it says, and what Change starts from', async () => {
    mocks.gig = { fee: 1000, status: 'confirmed', deposit_paid: true, deposit_amount: 800, payment_status: 'partial', paid_amount: null, kept_amount: 500 };
    mocks.kept.mockResolvedValue({ error: null });
    mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: true, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const field = screen.getByRole('textbox') as HTMLInputElement;
    expect(field.value).toBe('500');
    // All of it after all: the amount on record is the same one, so the answer is written too.
    fireEvent.change(field, { target: { value: '800' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.kept).toHaveBeenCalledWith('evt-1', 800));
    expect(await screen.findByText('€800')).toBeTruthy();
    // Paid in full since: the answer is the balance's to change.
    cleanup();
    mocks.gig = { ...mocks.gig, payment_status: 'paid', paid_amount: 1000, paid_later_amount: 500, kept_amount: null };
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    expect(await screen.findByText('€500')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    mocks.gig = {};
  });

  it('does not record text that is not an amount', async () => {
    mocks.record.mockClear();
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: '1,2,5' } });
    expect(await screen.findByText(/Enter an amount/)).toBeTruthy();
    const button = screen.getAllByRole('button').find((b) => /deposit received/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''));
    expect(button?.hasAttribute('disabled')).toBe(true);
  });
});
