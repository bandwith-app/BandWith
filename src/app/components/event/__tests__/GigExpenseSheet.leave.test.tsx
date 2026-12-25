/**
 * Dec 20 feedback 23 (gig expense) and 271: a tap outside a half-typed
 * expense asks first; a refused save stays next to the button, in words,
 * with Try again, and what was typed stays.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';
import { runGuarded } from '@/lib/unsavedGuard';

const addGigExpense = vi.fn(async (_row: Record<string, unknown>): Promise<{ error: unknown }> => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({ addGigExpense: (row: Record<string, unknown>) => addGigExpense(row) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { GigExpenseSheet } from '../GigExpenseSheet';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

beforeEach(() => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
});
const sending = () => waitFor(() => expect(addGigExpense).toHaveBeenCalled());

afterEach(cleanup);
const money = (n: number) => `$${n.toFixed(2)}`;

const Host: React.FC = () => {
  const [open, setOpen] = useState(true);
  return (
    <>
      <span>{open ? 'sheet open' : 'sheet closed'}</span>
      <GigExpenseSheet
        open={open}
        onClose={() => setOpen(false)}
        onSaved={() => {}}
        bandId="b1"
        eventId="e1"
        date="2026-07-04"
        fee={3600}
        unit="mi"
        formatMoney={money}
      />
    </>
  );
};

const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;

describe('gig expense: leaving and saving', () => {
  it('untouched: a tap outside closes at once', () => {
    render(<Host />);
    fireEvent.click(scrim());
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('typed: a tap outside asks, Keep editing keeps the text, Discard closes', async () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    fireEvent.click(scrim());
    const question = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(screen.getByText('sheet open')).toBeTruthy();
    fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('40');
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
  });

  it('a refused save stays by the button in words, with Ask an admin; the amount is kept', async () => {
    addGigExpense.mockResolvedValueOnce({ error: { message: 'new row violates row-level security policy', code: '42501' } });
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add $40.00' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('The expense was not saved. Only band admins can do this.');
    expect(alert.textContent).not.toMatch(/row-level/);
    expect(screen.getByText('sheet open')).toBeTruthy();
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('40');
    // Hub review of 316: a permission refusal offers Ask an admin; retrying it never helps.
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a tap outside while it saves neither closes nor writes twice (review 2, M1)', async () => {
    addGigExpense.mockClear();
    let finish: (v: { error: unknown }) => void = () => {};
    addGigExpense.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add $40.00' }));
    fireEvent.click(scrim());
    expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
    expect(screen.getByText('sheet open')).toBeTruthy();
    await sending();
    finish({ error: null });
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
    expect(addGigExpense).toHaveBeenCalledTimes(1);
  });

  it('Save in the question is the same save: the reason shows there, and editing clears it by the button (review 2)', async () => {
    addGigExpense.mockClear();
    addGigExpense.mockResolvedValueOnce({ error: { message: 'new row violates row-level security policy', code: '42501' } });
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    fireEvent.click(scrim());
    const question = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(question).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(question.textContent).toContain('The expense was not saved. Only band admins can do this.'));
    fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect(screen.getByRole('alert').textContent).toContain('Only band admins');
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '45' } });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(addGigExpense).toHaveBeenCalledTimes(1);
  });

  it('navigation asks, Save there fails: the question stays with the reason and the move is not cancelled (review 3, M1)', async () => {
    addGigExpense.mockClear();
    let answer: (v: { error: unknown }) => void = () => {};
    addGigExpense.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    const navA = vi.fn();
    const cancelA = vi.fn();
    act(() => runGuarded(navA, cancelA));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Save' }));
    // As in a browser: the server's answer comes outside any click, renders at default priority.
    const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    g.IS_REACT_ACT_ENVIRONMENT = false;
    Object.defineProperty(window, 'event', { value: undefined, configurable: true, writable: true });
    await sending();
    answer({ error: { message: 'new row violates row-level security policy', code: '42501' } });
    await new Promise((r) => setTimeout(r, 200));
    g.IS_REACT_ACT_ENVIRONMENT = true;
    expect(cancelA).not.toHaveBeenCalled();
    expect(navA).not.toHaveBeenCalled();
    const still = screen.getByRole('dialog', { name: 'Save your changes?' });
    expect(still.textContent).toContain('Only band admins can do this.');
  });

  it('a move made while the question saves replaces the first one (review 3, M2)', async () => {
    addGigExpense.mockClear();
    let answer: (v: { error: unknown }) => void = () => {};
    addGigExpense.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    const navA = vi.fn();
    const cancelA = vi.fn();
    act(() => runGuarded(navA, cancelA));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Save' }));
    // The question stays while its own Save runs (no flicker; review 5).
    expect(screen.getByRole('dialog', { name: 'Save your changes?' })).toBeTruthy();
    const navB = vi.fn();
    act(() => runGuarded(navB));
    expect(navB).not.toHaveBeenCalled();
    await sending();
    await act(async () => answer({ error: null }));
    await waitFor(() => expect(navB).toHaveBeenCalledTimes(1));
    expect(navA).not.toHaveBeenCalled();
    expect(cancelA).toHaveBeenCalledTimes(1);
    expect(addGigExpense).toHaveBeenCalledTimes(1);
  });

  it('a move while the Add save runs still asks (review 3, low 1)', async () => {
    addGigExpense.mockClear();
    let answer: (v: { error: unknown }) => void = () => {};
    addGigExpense.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add $40.00' }));
    const nav = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(nav, cancel));
    // It waits for the save, without a question that would hold the whole app (review 4).
    expect(nav).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
    await sending();
    await act(async () => answer({ error: null }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
    // Saved and clean: the move goes on.
    await waitFor(() => expect(nav).toHaveBeenCalledTimes(1));
    expect(cancel).not.toHaveBeenCalled();
    expect(addGigExpense).toHaveBeenCalledTimes(1);
  });

  it('a move while the Add save runs, and the save fails: the question opens with the reason (review 4)', async () => {
    addGigExpense.mockClear();
    let answer: (v: { error: unknown }) => void = () => {};
    addGigExpense.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add $40.00' }));
    const nav = vi.fn();
    act(() => runGuarded(nav));
    await sending();
    await act(async () => answer({ error: { message: 'new row violates row-level security policy', code: '42501' } }));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(q.textContent).toContain('Only band admins can do this.');
    expect(nav).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(nav).toHaveBeenCalledTimes(1));
  });
});

