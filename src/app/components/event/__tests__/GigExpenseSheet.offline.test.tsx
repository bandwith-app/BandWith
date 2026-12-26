/**
 * Case 18 (offline, Dec 24): a new expense written with no signal waits on this
 * phone and is sent by itself, once. (Before, audit 12-15 C-15: the button was off.)
 * One already on the server still needs internet to be changed.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const addGigExpense = vi.fn(async (_row: Record<string, unknown>): Promise<{ error: unknown; already?: true }> => ({ error: null }));
const correctSentExpense = vi.fn(async (_row: Record<string, unknown>, _earlier: unknown[], _seen?: unknown): Promise<{ error: unknown; changed?: object }> => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({ addGigExpense: (row: Record<string, unknown>) => addGigExpense(row), correctSentExpense: (row: Record<string, unknown>, ...more: [unknown[], unknown?]) => correctSentExpense(row, ...more) }));
const left = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/offline/keptActions', async (orig) => {
  const real = await orig<typeof import('@/lib/offline/keptActions')>();
  // It waits when the sheet looks, and has left when it is sent.
  return { ...real, waitingAction: async (...a: Parameters<typeof real.waitingAction>) => (left.on ? { row: {} } : real.waitingAction(...a)) };
});
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { GigExpenseSheet } from '../GigExpenseSheet';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';

const money = (n: number) => `$${n.toFixed(2)}`;
const show = (onClose = vi.fn()) => {
  render(<GigExpenseSheet open onClose={onClose} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="mi" formatMoney={money} />);
  fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
  return onClose;
};
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add $40.00' }));

beforeEach(() => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
  addGigExpense.mockClear();
});
afterEach(() => {
  cleanup();
  reportNetworkStatus(true);
});

describe('adding a gig expense offline', () => {
  it('no signal: kept on this phone with its own id, and the sheet closes', async () => {
    reportNetworkStatus(false);
    const onClose = show();
    add();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(addGigExpense).not.toHaveBeenCalled();
    const [m, ...more] = await getPendingMutations();
    expect(more).toEqual([]);
    expect(m).toMatchObject({ type: 'add_expense', payload: { eventId: 'e1', row: { id: expect.any(String), amount: expect.anything() } } });
  });

  it('online with no answer from the server: kept with the very id that was sent', async () => {
    addGigExpense.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } });
    const onClose = show();
    add();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [m] = await getPendingMutations();
    expect(m.payload.row.id).toBe(addGigExpense.mock.calls[0][0].id);
  });

  it('corrected while the first one leaves: the correction is written on it, not lost', async () => {
    left.on = true;
    addGigExpense.mockResolvedValueOnce({ error: null, already: true });
    const onClose = vi.fn();
    const expense = { id: 'x1', title: 'Parking', amount: 40, category: 'PARKING', date: '2026-07-04', waiting: true };
    render(<GigExpenseSheet open expense={expense as never} onClose={onClose} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="mi" formatMoney={money} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(correctSentExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'x1', amount: 45 }), [expect.objectContaining({ amount: 40 })]);
    left.on = false;
  });

  it('"not saved", but it had landed; saved again with another amount: that amount is written, never just "Saved"', async () => {
    correctSentExpense.mockClear();
    addGigExpense.mockResolvedValueOnce({ error: { code: '42501', message: 'permission denied' } });
    const onClose = show();
    add();
    await screen.findByRole('alert');
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '60' } });
    addGigExpense.mockResolvedValueOnce({ error: null, already: true });
    // Somebody corrected that one meanwhile: asked first, then mine goes over theirs.
    const theirs = { id: 'x', title: 'Parking', category: 'PARKING', amount: 45 };
    correctSentExpense.mockResolvedValueOnce({ error: null, changed: theirs });
    fireEvent.click(screen.getByRole('button', { name: 'Add $60.00' }));
    expect((await screen.findByRole('alert')).textContent).toContain('$45.00');
    expect(onClose).not.toHaveBeenCalled();
    expect(correctSentExpense.mock.calls[0]).toMatchObject([{ id: addGigExpense.mock.calls[0][0].id, amount: 60 }, [{ amount: 40 }], undefined]);
    addGigExpense.mockResolvedValueOnce({ error: null, already: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Add $60.00' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(correctSentExpense.mock.calls[1][2]).toEqual(theirs);
  });

  it('"not saved", closed, then another expense: it has an id of its own and never goes over the first', async () => {
    addGigExpense.mockResolvedValueOnce({ error: { code: '42501', message: 'permission denied' } });
    const el = (open: boolean) => <GigExpenseSheet open={open} onClose={() => {}} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="mi" formatMoney={money} />;
    const { rerender } = render(el(true));
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    add();
    await screen.findByRole('alert');
    const first = addGigExpense.mock.lastCall![0].id;
    rerender(el(false));
    rerender(el(true));
    fireEvent.click(await screen.findByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add $75.00' }));
    await waitFor(() => expect(addGigExpense.mock.lastCall![0].amount).toBe(75));
    expect(addGigExpense.mock.lastCall![0].id).not.toBe(first);
  });

  it('one already sent, no signal, the phone’s text enlarged: why Save is off stays beside it', () => {
    document.body.classList.add('bw-large-text');
    try {
      reportNetworkStatus(false);
      const expense = { id: 'x1', title: 'Parking', amount: 40, category: 'PARKING', date: '2026-07-04' };
      render(<GigExpenseSheet open expense={expense as never} onClose={vi.fn()} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="mi" formatMoney={money} />);
      const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
      expect(save.disabled).toBe(true);
      const line = screen.getByText('Needs internet: you’re offline.');
      expect(save.parentElement!.contains(line)).toBe(true);
      expect(line.closest('.overflow-y-auto')).toBeNull();
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('refused by the server: nothing is kept', async () => {
    addGigExpense.mockResolvedValueOnce({ error: { code: '42501', message: 'permission denied' } });
    const onClose = show();
    add();
    await screen.findByRole('alert');
    expect(onClose).not.toHaveBeenCalled();
    expect(await getPendingMutations()).toEqual([]);
  });
});
