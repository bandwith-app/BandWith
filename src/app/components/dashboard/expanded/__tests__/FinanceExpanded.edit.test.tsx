/**
 * 184 (Dec 20 feedback): a movement typed wrong in Home > Money can be fixed.
 * Tapping a manual row opens it with the fields it was created with, Save
 * writes the change, Delete asks first and then removes it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

// 158: a save returns the row it wrote (no row back is a refusal, not "Saved").
const createTransaction = vi.fn(async (_row: Record<string, unknown>) => ({ data: { id: 'new' }, error: null }));
type Written = { data: Record<string, unknown> | null; error: Error | null; changed?: Record<string, unknown> };
const updateTransaction = vi.fn(async (id: string, _u: Record<string, unknown>, _opened?: Record<string, unknown>, _mine?: Record<string, unknown>): Promise<Written> => ({ data: { id }, error: null }));
const deleteTransaction = vi.fn(async (_id: string): Promise<{ error: (Error & { refused?: boolean }) | null }> => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({
  createTransaction: (row: Record<string, unknown>) => createTransaction(row),
  updateTransaction: (id: string, u: Record<string, unknown>, opened?: Record<string, unknown>, mine?: Record<string, unknown>) =>
    mine ? updateTransaction(id, u, opened, mine) : updateTransaction(id, u, opened),
  deleteTransaction: (id: string) => deleteTransaction(id),
}));

// Rendering the sheet is slow on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

import { UserError } from '@/lib/userError';
import { FinanceExpanded } from '../FinanceExpanded';
import { moneyFlowOf } from '@/test/moneyFlowOf';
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

// A gig expense (plan F2) as Money lists it: it belongs to the gig.
const van: Transaction = {
  id: '00000000-0000-0000-0000-000000000185',
  band_id: 'b1',
  title: 'Van rental',
  amount: 180,
  type: 'expense',
  category: 'RENTAL' as Transaction['category'],
  event_id: 'evt-1',
  date: '2026-11-14',
  created_at: '2026-11-14T10:00:00Z',
  updated_at: '2026-11-14T10:00:00Z',
};

const renderMoney = (onTransactionAdded = vi.fn(), rows: Transaction[] = [strings]) => {
  render(
    <FinanceExpanded
      bandId="b1"
      onClose={() => {}}
      flow={moneyFlowOf(0, 4500)}
      transactions={rows}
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
        // Only what changed, over what the row had (audit of #764, C2).
        { amount: 45 },
        { amount: 4500, type: 'expense' },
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

  // Review L9: a refused delete ("…or it was already deleted") left a row already gone on the list.
  it('a refused delete reads the list again', async () => {
    deleteTransaction.mockResolvedValueOnce({
      error: Object.assign(new UserError('Not deleted: only band admins can delete this, or it was already deleted.'), { refused: true }),
    });
    const refetch = renderMoney();
    fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this transaction?' })).getByRole('button', { name: 'Delete' }));
    expect((await within(sheet).findByRole('alert')).textContent).toContain('already deleted');
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });

  // Review M1: closing (or deleting) an opened row left its fields in the form.
  it('closing an opened row, then Add: the form is empty', async () => {
    renderMoney();
    fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    fireEvent.click(within(sheet).getByRole('button', { name: /close/i }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit transaction' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    const add = await screen.findByRole('dialog', { name: 'Add transaction' });
    expect((within(add).getByLabelText('Description') as HTMLInputElement).value).toBe('');
    expect((within(add).getByLabelText(/^Amount/) as HTMLInputElement).value).toBe('');
    expect(within(add).getByRole('button', { name: 'Income' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('deleting an opened row, then Add: the form is empty', async () => {
    renderMoney();
    fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    const ask = await screen.findByRole('dialog', { name: 'Delete this transaction?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit transaction' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    const add = await screen.findByRole('dialog', { name: 'Add transaction' });
    expect((within(add).getByLabelText('Description') as HTMLInputElement).value).toBe('');
    expect((within(add).getByLabelText(/^Amount/) as HTMLInputElement).value).toBe('');
  });

  // Review L7: tapping the chip already on reset the category; a gig expense could become income.
  it('a gig expense keeps its category on a tap of "Expense" and cannot become income', async () => {
    renderMoney(vi.fn(), [van]);
    fireEvent.click(screen.getByRole('button', { name: /Van rental/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    const type = within(sheet).getByRole('group', { name: 'Transaction type' });
    expect(within(type).queryByRole('button', { name: 'Income' })).toBeNull();
    const expense = within(type).queryByRole('button', { name: 'Expense' });
    if (expense) fireEvent.click(expense);
    // Only the words changed: the type and category stay the row's.
    fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'New words' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(updateTransaction).toHaveBeenCalledWith(van.id, { title: 'New words' }, { title: van.title }),
    );
  });

  it('a manual row: tapping the type already on keeps the category', async () => {
    const studio = { ...strings, title: 'Studio day', category: 'STUDIO' as Transaction['category'] };
    renderMoney(vi.fn(), [studio]);
    fireEvent.click(screen.getByRole('button', { name: /Studio day/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Expense' }));
    // Only the words changed: the type and category stay the row's.
    fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'New words' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(updateTransaction).toHaveBeenCalledWith(studio.id, { title: 'New words' }, { title: studio.title }),
    );
  });
});

// Audit of #764 (C2): A opens the row, B changes its amount, A fixes the description: the amount went back.
describe('Money: two admins edit the same movement', () => {
  beforeEach(() => updateTransaction.mockClear());
  const open = async (rows?: Transaction[]) => {
    const refetch = renderMoney(vi.fn(), rows);
    fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
    return { sheet, refetch };
  };
  const field = (sheet: HTMLElement, name: string | RegExp) => within(sheet).getByLabelText(name) as HTMLInputElement;
  const save = (sheet: HTMLElement) => fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));

  it('a description fixed sends the description alone', async () => {
    const { sheet } = await open();
    fireEvent.change(field(sheet, 'Description'), { target: { value: 'Bass strings' } });
    save(sheet);
    await waitFor(() => expect(updateTransaction).toHaveBeenCalledWith(strings.id, { title: 'Bass strings' }, { title: 'Strings' }));
  });

  it('the same amount changed by both: says theirs, keeps what was typed, and saves over it only when asked again', async () => {
    updateTransaction.mockResolvedValueOnce({ data: null, error: null, changed: { ...strings, title: 'Guitar strings', amount: 60 } });
    const { sheet, refetch } = await open();
    fireEvent.change(field(sheet, /^Amount/), { target: { value: '45' } });
    save(sheet);
    const said = await within(sheet).findByText(/Someone else changed this transaction meanwhile/);
    expect(said.textContent).toMatch(/Guitar strings · equipment · -\S60 · Nov 12, 2026/i);
    expect(field(sheet, /^Amount/).value).toBe('45');
    // What was not changed here shows theirs.
    expect(field(sheet, 'Description').value).toBe('Guitar strings');
    expect(refetch).toHaveBeenCalled();
    save(sheet);
    await waitFor(() => expect(updateTransaction).toHaveBeenLastCalledWith(strings.id, { amount: 45 }, { amount: 60, type: 'expense' }));
  });

  // 12-26: it closed the sheet as if it had saved.
  it('nothing changed: Save waits, nothing is written', async () => {
    const { sheet } = await open();
    expect(within(sheet).getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    save(sheet);
    expect(updateTransaction).not.toHaveBeenCalled();
  });

  it('typed while the save was running: it stays when the answer is "changed"', async () => {
    let answer: (w: Written) => void = () => {};
    updateTransaction.mockImplementationOnce(() => new Promise<Written>((r) => (answer = r)));
    const { sheet } = await open();
    fireEvent.change(field(sheet, /^Amount/), { target: { value: '45' } });
    save(sheet);
    await waitFor(() => expect(updateTransaction).toHaveBeenCalled());
    fireEvent.change(field(sheet, 'Description'), { target: { value: 'Bass strings' } });
    answer({ data: null, error: null, changed: { ...strings, title: 'Guitar strings', amount: 60 } });
    await within(sheet).findByText(/Someone else changed this transaction meanwhile/);
    expect(field(sheet, 'Description').value).toBe('Bass strings');
  });

  it('a save with no answer, then typed back: written again, over either value', async () => {
    updateTransaction.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    const { sheet } = await open();
    fireEvent.change(field(sheet, /^Amount/), { target: { value: '45' } });
    save(sheet);
    await within(sheet).findByText(/Could not save the transaction/);
    fireEvent.change(field(sheet, /^Amount/), { target: { value: '4500' } });
    save(sheet);
    await waitFor(() => expect(updateTransaction).toHaveBeenLastCalledWith(strings.id, { amount: 4500 }, { amount: 4500, type: 'expense' }, { amount: 45 }));
  });

  it('a mileage row whose new amount got no answer, then typed back: its distance is written back too', async () => {
    const miles = { distance: 40, distance_unit: 'mi', distance_rate: 0.67, description: 'To the venue' };
    updateTransaction.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    const { sheet } = await open([{ ...strings, amount: 26.8, ...miles } as Transaction]);
    fireEvent.change(field(sheet, /^Amount/), { target: { value: '45' } });
    save(sheet);
    await within(sheet).findByText(/Could not save the transaction/);
    fireEvent.change(field(sheet, /^Amount/), { target: { value: '26.8' } });
    save(sheet);
    await waitFor(() => expect(updateTransaction).toHaveBeenLastCalledWith(strings.id, { amount: 26.8, ...miles }, { amount: 26.8, type: 'expense' }, { amount: 45 }));
  });
});
