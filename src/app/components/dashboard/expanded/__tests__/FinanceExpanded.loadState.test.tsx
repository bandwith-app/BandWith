/**
 * Block 7: a failed totals read says so. Nothing loaded -> "Couldn’t load" with
 * Try again (refetch); older totals on screen -> kept, with the not-up-to-date
 * note above them. Never old totals with no sign.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

vi.mock('@/lib/services/transactions', () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.setConfig({ testTimeout: 60_000 });

import { FinanceExpanded } from '../FinanceExpanded';

afterEach(cleanup);

describe('FinanceExpanded load state', () => {
  it('error and no data: Couldn’t load + Try again calls refetch, no $0 totals or empty state', () => {
    const refetch = vi.fn();
    render(<FinanceExpanded bandId="b1" onClose={() => {}} financialStats={null} transactions={[]} error={new Error('x')} onRefetch={refetch} />);
    expect(screen.getByText('Couldn’t load your numbers')).toBeTruthy();
    expect(screen.queryByText('No transactions yet')).toBeNull();
    expect(screen.queryByText('Net profit')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('error with older data: totals stay, with the not-up-to-date note and Try again', () => {
    const refetch = vi.fn();
    render(
      <FinanceExpanded bandId="b1" onClose={() => {}} financialStats={{ totalIncome: 900, totalExpenses: 100, netProfit: 800 }} transactions={[]} error={new Error('x')} onRefetch={refetch} />,
    );
    expect(screen.getByText('Net profit')).toBeTruthy();
    expect(screen.getByText('Revenue')).toBeTruthy();
    expect(screen.getByText(/Couldn’t update\./)).toBeTruthy();
    expect(screen.queryByText('Couldn’t load your numbers')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('the note carries the time these totals were loaded, not the app-wide last sync (L6)', async () => {
    const { LAST_SYNCED_KEY, updatedWhen } = await import('@/lib/lastSynced');
    localStorage.setItem(LAST_SYNCED_KEY, String(Date.now()));
    const old = Date.now() - 3 * 24 * 3600 * 1000;
    const stats = { totalIncome: 900, totalExpenses: 100, netProfit: 800 };
    render(<FinanceExpanded bandId="b1" onClose={() => {}} financialStats={stats} transactions={[]} error={new Error('x')} savedAt={old} />);
    expect(updatedWhen(old)).not.toBe(updatedWhen(Date.now()));
    expect(screen.getByText(/Saved copy from/).textContent).toContain(updatedWhen(old));
    cleanup();
    render(<FinanceExpanded bandId="b1" onClose={() => {}} financialStats={stats} transactions={[]} error={new Error('x')} />);
    expect(screen.getByText('Couldn’t update. This is a saved copy.')).toBeTruthy();
  });

  it('no error: no note', () => {
    render(<FinanceExpanded bandId="b1" onClose={() => {}} financialStats={{ totalIncome: 900, totalExpenses: 100, netProfit: 800 }} transactions={[]} />);
    expect(screen.queryByText(/Couldn’t/)).toBeNull();
  });
});
