/** F10: "Record a payment" with an amount, on a gig with no quote. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ record: vi.fn(), back: vi.fn() }));
vi.mock('@/lib/services/gigPayment', () => ({
  GIG_PAID_CHANGED: 'a', MONEY_OWED: 'b', owedCount: () => 0, setGigPaid: vi.fn(), setRestPaid: vi.fn(), setSaidPaid: vi.fn(), recordPayment: mocks.record, takeBackPayments: mocks.back,
}));
vi.mock('@/lib/appToast', () => ({ showAppToast: vi.fn(), dismissAppToast: vi.fn(), APP_TOAST_EVENT: 'bw:toast' }));
import { RecordPaymentSheet } from '../RecordPaymentSheet';
import { FeePayoutsContent } from '../../event/FeePayoutsContent';
import { mostPaid, paymentOver } from '@/lib/paymentLimit';

const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const onClose = vi.fn();
const show = (p: Partial<React.ComponentProps<typeof RecordPaymentSheet>> = {}) =>
  render(<RecordPaymentSheet eventId="e1" title="Rooftop" open onClose={onClose} price={1800} came={0} money={money} {...p} />);
const type = (v: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: v } });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Record a payment (F10)', () => {
  it('$500 of $1,800: says what is left, and saves it', async () => {
    mocks.record.mockResolvedValue({ error: null });
    show();
    type('500');
    expect(screen.getByRole('status').textContent).toBe('Then $1,300 is still to collect.');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith('e1', 500));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('with a part in: a second one says its day, the last one pays the gig, and it can be taken back', async () => {
    mocks.back.mockResolvedValue({ error: null });
    show({ came: 500 });
    type('300');
    expect(screen.getByRole('status').textContent).toBe('Then $1,000 is still to collect. It is added to the $500 already received, and counts on that day.');
    type('1300');
    expect(screen.getByRole('status').textContent).toBe('With this the gig is paid in full.');
    fireEvent.click(screen.getByRole('button', { name: 'Mark as not received' }));
    await waitFor(() => expect(mocks.back).toHaveBeenCalledWith('e1'));
  });

  it('over the price it asks; far over it is not saved', async () => {
    mocks.record.mockResolvedValue({ error: null });
    show();
    type('18000');
    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
    type('1900');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith('e1', 1900));
  });

  it('the limit is the one of the server (352): twice the price, or 500 over a small one', () => {
    expect([mostPaid(3500), mostPaid(200), mostPaid(0)]).toEqual([7000, 700, undefined]);
    expect([paymentOver(3500, 3500), paymentOver(3500, 7000), paymentOver(3500, 7000.01), paymentOver(0, 99)]).toEqual([null, 'over', 'far', null]);
  });

  it('the Money of the gig says the part, not "Not paid yet", and has the way in', () => {
    const onRecord = vi.fn();
    render(<FeePayoutsContent feeValue="$1,800" isAdmin members={[]} formatMoney={money} bandFund={0} bandFundPct={null} paidSupported client={{ paid: false, onMarkPaid: () => {}, onRecord, part: { paid: 500, rest: 1300 } }} />);
    expect(screen.getByTestId('client-payment').textContent).toContain('$500 paid, $1,300 still to collect');
    fireEvent.click(screen.getByRole('button', { name: 'Record a payment' }));
    expect(onRecord).toHaveBeenCalled();
  });
});
