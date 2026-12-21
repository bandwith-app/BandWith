/**
 * Dec 20 feedback 23 (gig expense) and 271: a tap outside a half-typed
 * expense asks first; a refused save stays next to the button, in words,
 * with Try again, and what was typed stays.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const addGigExpense = vi.fn(async (_row: Record<string, unknown>): Promise<{ error: unknown }> => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({ addGigExpense: (row: Record<string, unknown>) => addGigExpense(row) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { GigExpenseSheet } from '../GigExpenseSheet';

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

  it('a refused save stays by the button in words, with Try again; the amount is kept', async () => {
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
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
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
});

