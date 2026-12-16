/**
 * Audit 12-15 C-15: an expense can't wait in the offline queue. Offline, the
 * sheet said so only after Save ("not saved, check your connection"). Now the
 * button is off and the line says why before the tap.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const addGigExpense = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
vi.mock('@/lib/services/transactions', () => ({ addGigExpense: (row: Record<string, unknown>) => addGigExpense(row) }));

import { GigExpenseSheet } from '../GigExpenseSheet';
import { reportNetworkStatus } from '@/lib/offline/networkState';

const money = (n: number) => `$${n.toFixed(2)}`;
afterEach(() => reportNetworkStatus(true));

describe('adding a gig expense offline', () => {
  it('says it needs internet and keeps the button off; back online it works', () => {
    reportNetworkStatus(false);
    render(<GigExpenseSheet open onClose={() => {}} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-07-04" fee={3600} unit="mi" formatMoney={money} />);
    fireEvent.change(screen.getByLabelText('Miles'), { target: { value: '120' } });
    expect(screen.getByText('Needs internet: you’re offline.')).toBeTruthy();
    const add = screen.getByRole('button', { name: 'Add $91.20' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.click(add);
    expect(addGigExpense).not.toHaveBeenCalled();
    act(() => reportNetworkStatus(true));
    expect(screen.queryByText('Needs internet: you’re offline.')).toBeNull();
    expect((screen.getByRole('button', { name: 'Add $91.20' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
