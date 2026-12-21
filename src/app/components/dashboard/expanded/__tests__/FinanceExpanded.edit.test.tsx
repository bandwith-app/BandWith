/**
 * 184 (Dec 20 feedback): a movement typed wrong in Home > Money can be fixed.
 * Tapping a manual row opens it with the fields it was created with, Save
 * writes the change, Delete asks first and then removes it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const createTransaction = vi.fn(async (_row: Record<string, unknown>) => ({ data: null, error: null }));
const updateTransaction = vi.fn(async (_id: string, _u: Record<string, unknown>) => ({ data: null, error: null }));
const deleteTransaction = vi.fn(async (_id: string) => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({
  createTransaction: (row: Record<string, unknown>) => createTransaction(row),
  updateTransaction: (id: string, u: Record<string, unknown>) => updateTransaction(id, u),
  deleteTransaction: (id: string) => deleteTransaction(id),
}));

import { FinanceExpanded } from '../FinanceExpanded';
import type { Transaction } from '@/lib/services/transactions';

const strings: Transaction = {
  id: '00000000-0000-0000-0000-000000000184',
  band_id: 'b1',
  title: 'Strings',
  amount: 4500,
  type: 'expense',
  category: 'EQUIPMENT' as Transaction['category'],
  date: '2026-11-12',
  created_at: '2026-11-12T10:00:00Z',
  updated_at: '2026-11-12T10:00:00Z',
};

const renderMoney = (onTransactionAdded = vi.fn()) => {
  render(
    <FinanceExpanded
      bandId="b1"
      onClose={() => {}}
      financialStats={{ totalIncome: 0, totalExpenses: 4500, netProfit: -4500 }}
      transactions={[strings]}
      onTransactionAdded={onTransactionAdded}
    />,
  );
  return onTransactionAdded;
};

describe('Money: a manual movement can be edited and deleted (184)', () => {
  beforeEach(() => {
    createTransaction.mockClear();
    updateTransaction.mockClear();
    deleteTransaction.mockClear();
  });

  it('tapping the row opens it with its amount; Save updates that row', async () => {
    const refetch = renderMoney();
    fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    const amount = within(sheet).getByLabelText(/^Amount/) as HTMLInputElement;
    expect(amount.value).toBe('4500');
    expect((within(sheet).getByLabelText('Description') as HTMLInputElement).value).toBe('Strings');
    fireEvent.change(amount, { target: { value: '45' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(updateTransaction).toHaveBeenCalledWith(
        strings.id,
        expect.objectContaining({ amount: 45, title: 'Strings', type: 'expense', category: 'EQUIPMENT', date: '2026-11-12' }),
      ),
    );
    expect(createTransaction).not.toHaveBeenCalled();
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });

  it('Delete asks first, then removes the row', async () => {
    const refetch = renderMoney();
    fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    const ask = await screen.findByRole('dialog', { name: 'Delete this transaction?' });
    expect(deleteTransaction).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(deleteTransaction).toHaveBeenCalledWith(strings.id));
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });
});
