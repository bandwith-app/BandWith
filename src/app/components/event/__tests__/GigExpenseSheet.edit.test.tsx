/**
 * 185 (Dec 20 feedback): a gig expense can be corrected, not only deleted.
 * Tapping the row in Fee & payouts opens it in the expense sheet with its
 * fields filled in; Save updates that row, Delete goes through the caller.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const addGigExpense = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
const updateGigExpense = vi.fn(async (_id: string, _row: Record<string, unknown>, _clear?: boolean) => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({
  addGigExpense: (row: Record<string, unknown>) => addGigExpense(row),
  updateGigExpense: (id: string, row: Record<string, unknown>, clear?: boolean) => updateGigExpense(id, row, clear),
}));

import { GigExpenseSheet } from '../GigExpenseSheet';
import { FeePayoutsContent } from '../FeePayoutsContent';
import type { GigExpense } from '@/lib/services/transactions';

const money = (n: number) => `$${n.toFixed(2)}`;
const parking: GigExpense = { id: 'x40', title: 'Parking', amount: 40, category: 'PARKING', date: '2026-11-10' };

describe('a gig expense can be edited (185)', () => {
  beforeEach(() => {
    addGigExpense.mockClear();
    updateGigExpense.mockClear();
  });

  it('Fee & payouts: tapping an expense opens it', () => {
    const onEditExpense = vi.fn();
    render(
      <FeePayoutsContent
        isAdmin
        feeLabel="Band fee"
        feeValue="$1,000"
        members={[]}
        bandFund={960}
        bandFundPct={96}
        paidSupported={false}
        formatMoney={money}
        expenses={[parking]}
        onAddExpense={() => {}}
        onDeleteExpense={() => {}}
        onEditExpense={onEditExpense}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Parking' }));
    expect(onEditExpense).toHaveBeenCalledWith('x40');
  });

  it('the sheet opens filled in; Save updates the same row with the new amount', async () => {
    const onSaved = vi.fn();
    render(
      <GigExpenseSheet
        open
        onClose={() => {}}
        onSaved={onSaved}
        bandId="b1"
        eventId="e1"
        date="2026-11-10"
        fee={1000}
        unit="mi"
        formatMoney={money}
        expense={parking}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Edit expense' })).toBeTruthy();
    const amount = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(amount.value).toBe('40');
    fireEvent.change(amount, { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(addGigExpense).not.toHaveBeenCalled();
    expect(updateGigExpense).toHaveBeenCalledWith('x40', expect.objectContaining({ amount: 45, category: 'PARKING', title: 'Parking', date: '2026-11-10' }), false);
  });

  it('a travel expense saved as an amount stays an amount; Delete is handed to the caller', async () => {
    const onDelete = vi.fn();
    const van: GigExpense = { id: 'x180', title: 'Van rental', amount: 180, category: 'travel', date: '2026-10-02' };
    render(
      <GigExpenseSheet open onClose={() => {}} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-10-02" fee={2400} unit="mi" formatMoney={money} expense={van} onDelete={onDelete} />,
    );
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('180');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith('x180');
  });
});
