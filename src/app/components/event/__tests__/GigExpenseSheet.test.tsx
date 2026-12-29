/**
 * Plan F2: "+ Expense" on a gig. Mileage prefills the IRS rate of the gig
 * date for US bands; the band fund takes the expenses out and can show a loss.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const addGigExpense = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({ addGigExpense: (row: Record<string, unknown>) => addGigExpense(row) }));

import { GigExpenseSheet } from '../GigExpenseSheet';
import { FeePayoutsContent } from '../FeePayoutsContent';

const money = (n: number) => `$${n.toFixed(2)}`;

describe('adding a gig expense', () => {
  it('mileage: the IRS rate of the gig date is prefilled; the row keeps distance, unit and rate', async () => {
    const onSaved = vi.fn();
    render(
      <GigExpenseSheet open onClose={() => {}} onSaved={onSaved} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="mi" us formatMoney={money} />,
    );
    expect((screen.getByLabelText('Rate per mile') as HTMLInputElement).value).toBe('0.76');
    fireEvent.change(screen.getByLabelText('Miles'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add $91.20' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(addGigExpense).toHaveBeenCalledWith(
      expect.objectContaining({ event_id: 'e1', type: 'expense', category: 'TRAVEL', amount: 91.2, distance: 120, distance_unit: 'mi', distance_rate: 0.76 }),
    );
  });

  it('miles without being a US band: no IRS rate and no IRS words', () => {
    render(<GigExpenseSheet open onClose={() => {}} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="mi" formatMoney={money} />);
    expect((screen.getByLabelText('Rate per mile') as HTMLInputElement).value).toBe('');
    expect(screen.queryByText(/IRS/)).toBeNull();
    cleanup();
  });

  it('commission: a percent of the gig fee', async () => {
    addGigExpense.mockClear();
    render(<GigExpenseSheet open onClose={() => {}} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="km" formatMoney={money} />);
    expect(screen.queryByText(/IRS/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Commission' }));
    fireEvent.change(screen.getByLabelText('Percent of the gig fee ($3600.00)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add $360.00' }));
    await waitFor(() => expect(addGigExpense).toHaveBeenCalledWith(expect.objectContaining({ category: 'COMMISSION', amount: 360, title: 'Commission 10%' })));
  });
});

describe('Fee & payouts with expenses', () => {
  it('lists them and shows a loss when they eat the fee', () => {
    render(
      <FeePayoutsContent
        isAdmin
        feeLabel="Band fee"
        feeValue="$1,000"
        members={[{ userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Lead vocals', status: 'confirmed', fee: 900 } as any]}
        bandFund={-200}
        bandFundPct={null}
        paidSupported={false}
        formatMoney={money}
        expenses={[{ id: 'x1', title: 'Van rental', amount: 300, category: 'travel', date: '2026-07-04' }]}
        onAddExpense={() => {}}
      />,
    );
    expect(screen.getByText('Van rental')).toBeTruthy();
    // UX audit 12-15 D-10: the chip's word, Mileage, on the row too.
    expect(screen.getByText('Mileage')).toBeTruthy();
    expect(screen.getByText('Band fund · loss')).toBeTruthy();
    expect(screen.getByText('−$200.00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
  });
});
