/** F11: $10,500 on a $3,500 quote was taken without a word. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock('@/lib/services/gigPayment', () => ({ setKept: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/services/quoteLinks', () => ({
  getBalanceGig: vi.fn(async () => ({
    data: { id: 'evt-1', status: 'tentative', currency: 'USD', event_date: '2027-06-12', fee: 3500, deposit_amount: null, deposit_paid: false, payment_status: 'pending' },
    error: null,
  })),
}));
vi.mock('@/lib/services/quotes', () => ({ recordQuoteDeposit: mocks.record }));
vi.setConfig({ testTimeout: 30_000 });
import { DepositReceivedSheet } from '../DepositReceivedSheet';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0007', status: 'ACCEPTED', clientName: 'Sarah Miller', currency: 'USD',
  total: 3500, depositRequired: true, depositPercentage: 30, eventDate: '2027-06-12',
} as unknown as React.ComponentProps<typeof DepositReceivedSheet>['quote'];
const save = () => screen.getByRole('button', { name: /Mark deposit received/ });

beforeEach(() => mocks.record.mockReset().mockResolvedValue({ data: { eventId: 'evt-1', received: true, confirmed: true, created: false }, error: null }));
afterEach(cleanup);

describe('A deposit over the total (F11)', () => {
  it('a zero too many is not saved, and the field says why', async () => {
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: '10500' } });
    expect(screen.getByText('That’s far more than the quote’s total. Check the amount.')).toBeTruthy();
    expect(save().hasAttribute('disabled')).toBe(true);
  });

  it('nothing came in: there is no deposit to record', async () => {
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: '0' } });
    expect(save().hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '100' } });
    expect(save().hasAttribute('disabled')).toBe(false);
  });

  it('a little more asks first: the amount can be changed, or saved with its tips', async () => {
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: '3700' } });
    fireEvent.click(save());
    expect(await screen.findByText('$3,700 is more than the $3,500 of the quote. Save it if tips or extra hours are in it.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Change the amount' })[0]);
    expect(mocks.record).not.toHaveBeenCalled();
    fireEvent.click(save());
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Save anyway' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: 'Save anyway' })[0]);
    await waitFor(() => expect(mocks.record.mock.calls[0]?.[1].amount).toBe(3700));
  });

  it('refused by the server (an older app, another price meanwhile): the reason is said', async () => {
    mocks.record.mockResolvedValue({ data: null, error: { message: 'x', code: 'P0001', hint: 'BW_PAYMENT_TOO_HIGH' } });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    await screen.findByRole('textbox');
    fireEvent.click(save());
    expect((await screen.findByRole('alert')).textContent).toContain('far more than the quote’s total');
  });
});
