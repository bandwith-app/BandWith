/**
 * Merge of 185 (edit a saved expense) with #739's leave guard: an expense opened
 * to edit closes at once while unchanged, and asks first once something changed.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { GigExpense } from '@/lib/services/transactions';

vi.mock('@/lib/services/transactions', () => ({
  addGigExpense: vi.fn(async () => ({ error: null })),
  updateGigExpense: vi.fn(async () => ({ error: null })),
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { GigExpenseSheet } from '../GigExpenseSheet';

afterEach(cleanup);
const money = (n: number) => `$${n.toFixed(2)}`;
const parking = { id: 'x40', title: 'Parking', amount: 40, category: 'PARKING', date: '2026-11-10' } as GigExpense;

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
        date="2026-11-10"
        fee={2400}
        unit="mi"
        formatMoney={money}
        expense={parking}
        onDelete={() => {}}
      />
    </>
  );
};
const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;

describe('editing a saved expense: leaving', () => {
  it('unchanged: a tap outside closes at once', () => {
    render(<Host />);
    fireEvent.click(scrim());
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('changed: a tap outside asks first', async () => {
    render(<Host />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '45' } });
    fireEvent.click(scrim());
    expect(await screen.findByRole('dialog', { name: 'Save your changes?' })).toBeTruthy();
    expect(screen.getByText('sheet open')).toBeTruthy();
  });
});
