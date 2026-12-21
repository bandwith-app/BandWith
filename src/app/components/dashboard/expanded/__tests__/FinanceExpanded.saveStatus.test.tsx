/**
 * 158 (Dec 20 feedback), Money flow part: adding a movement closed the sheet
 * with no message, and a failed save showed the server's raw text. Now a save
 * says "Saved" (the sheet closes), a failure stays next to the button in the
 * app's words with Try again, and a quiet refusal is never "Saved".
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';

const svc = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/lib/services/transactions', () => ({
  createTransaction: svc.create,
  updateTransaction: svc.update,
  deleteTransaction: svc.remove,
}));
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: svc.toast }));

vi.setConfig({ testTimeout: 60_000 });

import { FinanceExpanded } from '../FinanceExpanded';
import type { Transaction } from '@/lib/services/transactions';

const strings: Transaction = {
  id: '00000000-0000-0000-0000-000000000158',
  band_id: 'b1',
  title: 'Strings',
  amount: 45,
  type: 'expense',
  category: 'EQUIPMENT' as Transaction['category'],
  date: '2026-11-12',
  created_at: '2026-11-12T10:00:00Z',
  updated_at: '2026-11-12T10:00:00Z',
};

const renderMoney = (refetch = vi.fn()) => {
  render(
    <FinanceExpanded
      bandId="b1"
      onClose={() => {}}
      financialStats={{ totalIncome: 0, totalExpenses: 45, netProfit: -45 }}
      transactions={[strings]}
      onTransactionAdded={refetch}
    />,
  );
  return refetch;
};

const addIncome = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
  const sheet = await screen.findByRole('dialog', { name: 'Add transaction' });
  fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'Year-End Gala' } });
  fireEvent.change(within(sheet).getByLabelText(/^Amount/), { target: { value: '9999' } });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Add income' }));
  return sheet;
};

const openStrings = async () => {
  fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
  return screen.findByRole('dialog', { name: 'Edit transaction' });
};

beforeEach(() => {
  for (const m of Object.values(svc)) m.mockReset();
  svc.create.mockResolvedValue({ data: { id: 'new' }, error: null });
  svc.update.mockResolvedValue({ data: { id: strings.id }, error: null });
  svc.remove.mockResolvedValue({ error: null });
});
afterEach(cleanup);

describe('158: Money flow says how a save went', () => {
  it('a movement added: the sheet closes and says "Saved"', async () => {
    const refetch = renderMoney();
    await addIncome();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add transaction' })).toBeNull());
    expect(svc.toast).toHaveBeenCalledWith('Saved', 'success');
    expect(refetch).toHaveBeenCalled();
  });

  it('a failed save stays next to the button in the app’s words, with Try again that saves', async () => {
    svc.create.mockResolvedValueOnce({ data: null, error: Object.assign(new Error('new row violates row-level security policy for table "transactions"'), { code: '42501' }) });
    const refetch = renderMoney();
    const sheet = await addIncome();
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Could not save the transaction.');
    expect(alert.textContent).not.toContain('row-level security');
    expect(svc.toast).not.toHaveBeenCalled();
    expect(refetch).not.toHaveBeenCalled();
    // What was typed stays; Try again saves it and closes the sheet.
    expect((within(sheet).getByLabelText('Description') as HTMLInputElement).value).toBe('Year-End Gala');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add transaction' })).toBeNull());
    expect(svc.create).toHaveBeenCalledTimes(2);
    expect(svc.toast).toHaveBeenCalledWith('Saved', 'success');
    expect(refetch).toHaveBeenCalled();
  });

  it('an edit the server quietly refused (no row back) is not "Saved"', async () => {
    svc.update.mockResolvedValueOnce({ data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } });
    renderMoney();
    const sheet = await openStrings();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Not saved. You can’t change this anymore: ask a band admin.');
    expect(alert.textContent).not.toContain('JSON object');
    expect(svc.toast).not.toHaveBeenCalled();
  });

  it('a movement deleted says so; a refused delete says why, in the app’s words', async () => {
    svc.remove.mockResolvedValueOnce({ error: Object.assign(new Error('Not deleted: only band admins can delete this, or it was already deleted.'), { refused: true }) });
    renderMoney();
    const sheet = await openStrings();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this transaction?' })).getByRole('button', { name: 'Delete' }));
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Not deleted: only band admins can delete this, or it was already deleted.');

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit transaction' })).toBeNull());
    expect(svc.toast).toHaveBeenCalledWith('Transaction deleted', 'success');
  });

  it('a raw delete failure never shows the server’s text', async () => {
    svc.remove.mockResolvedValueOnce({ error: Object.assign(new Error('permission denied for table transactions'), { code: '42501' }) });
    renderMoney();
    const sheet = await openStrings();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this transaction?' })).getByRole('button', { name: 'Delete' }));
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Could not delete the transaction.');
    expect(alert.textContent).not.toContain('permission denied');
  });
});
