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
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

vi.setConfig({ testTimeout: 60_000 });

import { FinanceExpanded } from '../FinanceExpanded';
import { moneyFlowOf } from '@/test/moneyFlowOf';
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
      flow={moneyFlowOf(0, 45)}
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
    svc.create.mockResolvedValueOnce({ data: null, error: Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }) });
    const refetch = renderMoney();
    const sheet = await addIncome();
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Could not save the transaction.');
    expect(alert.textContent).not.toContain('canceling statement');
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
    fireEvent.change(within(sheet).getByLabelText(/^Amount/), { target: { value: '50' } });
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

    // Review L6: no Try again on a refusal; Delete again works once it is allowed.
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this transaction?' })).getByRole('button', { name: 'Delete' }));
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

describe('158 review', () => {
  it('M3: X on a typed movement asks first; Save there saves it and closes', async () => {
    const refetch = renderMoney();
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add transaction' });
    fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'Year-End Gala' } });
    fireEvent.change(within(sheet).getByLabelText(/^Amount/), { target: { value: '9999' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Add transaction' })).toBeTruthy();
    expect(svc.create).not.toHaveBeenCalled();
    const ask = screen.getByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add transaction' })).toBeNull());
    expect(svc.create).toHaveBeenCalledTimes(1);
    expect(refetch).toHaveBeenCalled();
  });

  it('M3: Discard drops what was typed; an untouched form closes without asking', async () => {
    renderMoney();
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    let sheet = await screen.findByRole('dialog', { name: 'Add transaction' });
    fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'Strings' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add transaction' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    sheet = await screen.findByRole('dialog', { name: 'Add transaction' });
    expect((within(sheet).getByLabelText('Description') as HTMLInputElement).value).toBe('');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add transaction' })).toBeNull());
    expect(screen.queryByText('Save your changes?')).toBeNull();
  });

  it('M3: an opened row closes without asking until something changes', async () => {
    renderMoney();
    const sheet = await openStrings();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit transaction' })).toBeNull());
    expect(screen.queryByText('Save your changes?')).toBeNull();
  });

  it('L6: a refused delete offers no Try again; pressing Save clears the delete error', async () => {
    svc.remove.mockResolvedValueOnce({ error: Object.assign(new Error('Not deleted: only band admins can delete this, or it was already deleted.'), { refused: true }) });
    svc.update.mockReturnValueOnce(new Promise(() => {}));
    renderMoney();
    const sheet = await openStrings();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this transaction?' })).getByRole('button', { name: 'Delete' }));
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Not deleted');
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.change(within(sheet).getByLabelText(/^Amount/), { target: { value: '50' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(sheet).queryByText(/Not deleted/)).toBeNull());
  });

  it('L6: pressing Delete clears the save error', async () => {
    svc.update.mockResolvedValueOnce({ data: null, error: { code: 'PGRST116', message: 'x' } });
    svc.remove.mockReturnValueOnce(new Promise(() => {}));
    renderMoney();
    const sheet = await openStrings();
    fireEvent.change(within(sheet).getByLabelText(/^Amount/), { target: { value: '50' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await within(sheet).findByText(/Not saved\. You can’t change this anymore/);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this transaction?' })).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(within(sheet).queryByText(/Not saved\. You can’t change this anymore/)).toBeNull());
  });

  it('audit M2: Try again after a lost answer is the same row, never a second one', async () => {
    svc.create.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    // The first try had been written: its id is taken.
    svc.create.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key' } });
    svc.update.mockImplementation(async (id: string) => ({ data: { id }, error: null }));
    renderMoney();
    const sheet = await addIncome();
    await within(sheet).findByRole('alert');
    fireEvent.change(within(sheet).getByLabelText(/^Amount/), { target: { value: '999' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add income' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add transaction' })).toBeNull());
    const [first, second] = svc.create.mock.calls.map((c) => c[0].id);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    // Its row takes what is typed now.
    expect(svc.update).toHaveBeenCalledWith(first, expect.objectContaining({ amount: 999, title: 'Year-End Gala' }));
    // The next movement is another row.
    await addIncome();
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(3));
    expect(svc.create.mock.calls[2][0].id).not.toBe(first);
  });

  it('audit M2: after a failed try, another movement typed in a new opening is another row', async () => {
    svc.create.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    renderMoney();
    let sheet = await addIncome();
    await within(sheet).findByRole('alert');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    const leave = screen.queryByRole('button', { name: /Keep it for later|Leave|Close without saving/ });
    if (leave) fireEvent.click(leave);
    fireEvent.click(await screen.findByRole('button', { name: 'Add transaction' }));
    sheet = await screen.findByRole('dialog', { name: 'Add transaction' });
    fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'Merch table' } });
    fireEvent.change(within(sheet).getByLabelText(/^Amount/), { target: { value: '80' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add income' }));
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(2));
    expect(svc.create.mock.calls[1][0].id).not.toBe(svc.create.mock.calls[0][0].id);
  });
});
