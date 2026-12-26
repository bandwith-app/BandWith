/**
 * Money flow says what came in, what went out and what is left (hub, Dec 22). It said "Revenue",
 * "Expenses" and "Net profit" of the typed entries only, so its Revenue was not Home's.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const askSpot = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/transactions', () => ({ createTransaction: vi.fn(), updateTransaction: vi.fn(), deleteTransaction: vi.fn(), getTransaction: vi.fn() }));
vi.mock('@/lib/spotlight', async (real) => ({ ...(await real<typeof import('@/lib/spotlight')>()), askSpot }));
vi.setConfig({ testTimeout: 60_000 });

import { FinanceExpanded } from '../FinanceExpanded';
import { moneyFlowOf } from '@/test/moneyFlowOf';
import { setActiveCurrency } from '@/lib/currency';
import type { Transaction } from '@/lib/services/transactions';

const row = (over: Partial<Transaction>): Transaction => ({
  id: 't1', band_id: 'b1', title: 'Cash for Marta', amount: 250, type: 'expense', category: 'OTHER' as Transaction['category'],
  date: '2026-10-15', created_at: '2026-10-15T10:00:00Z', updated_at: '2026-10-15T10:00:00Z', ...over,
});
const page = (props: Partial<React.ComponentProps<typeof FinanceExpanded>>) => render(<FinanceExpanded bandId="b1" onClose={() => {}} transactions={[]} {...props} />);

beforeEach(() => {
  askSpot.mockReset();
  setActiveCurrency('USD', 'b1', true);
});
afterEach(cleanup);

describe('Money flow: in, out, left', () => {
  it('the three numbers, with the exact amounts Analytics shows', () => {
    page({ flow: moneyFlowOf(3160, 2300) });
    expect(screen.getByTestId('flow-in').textContent).toContain('Money in 2026');
    expect(screen.getByTestId('flow-in').textContent).toContain('$3,160');
    expect(screen.getByTestId('flow-out').textContent).toContain('$2,300');
    expect(screen.getByTestId('flow-left').textContent).toContain('Left');
    expect(screen.getByTestId('flow-left').textContent).toContain('$860');
    expect(screen.getByTestId('flow-left').textContent).not.toContain('.00');
    expect(screen.getByText(/By the day the money moved/)).toBeTruthy();
    expect(screen.queryByText(/not confirmed yet/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/Revenue|Net profit/);
  });

  it('more out than in reads as a minus', () => {
    page({ flow: moneyFlowOf(100, 1600) });
    expect(screen.getByRole('img', { name: 'Left: -$1.5k' })).toBeTruthy();
    expect(screen.getByTestId('flow-left').textContent).toContain('−$1,500');
  });

  it('nothing read yet: no $0', () => {
    page({ flow: null, loading: true });
    expect(screen.getByTestId('flow-in').textContent).not.toContain('$');
    expect(screen.queryByTestId('flow-notes')).toBeNull();
  });

  it('money sent and not confirmed yet is said apart', () => {
    page({ flow: moneyFlowOf(3160, 2300, { sent: 250 }) });
    expect(screen.getByText('Money out includes $250 sent to musicians and not confirmed yet.')).toBeTruthy();
  });

  it('an entry already on a gig says which payment it was taken for', () => {
    page({
      flow: moneyFlowOf(2000, 550, { once: { t1: { gig: 'Hudson Valley Wedding', musician: 'Marta C.', date: '2026-10-14' }, t2: { gig: 'Hudson Valley Wedding', musician: null, date: '2026-09-01' }, t3: { gig: '', musician: null, date: '2026-10-14' } } }),
      transactions: [row({}), row({ id: 't2', type: 'income', title: 'Deposit' }), row({ id: 't3', title: 'Cash' }), row({ id: 't4', title: 'Parking' })],
    });
    expect(screen.getByRole('button', { name: /Cash for Marta/ }).textContent).toContain('Counted once: it’s Marta C.’s pay for Hudson Valley Wedding, Oct 14.');
    expect(screen.getByRole('button', { name: /Deposit/ }).textContent).toContain('Counted once: it’s the client’s payment for Hudson Valley Wedding, Sep 1.');
    expect(screen.getByRole('button', { name: /^Cash(?! for)/ }).textContent).toContain('Counted once: it’s a musician’s pay for Untitled, Oct 14.');
    expect(screen.getByRole('button', { name: /Parking/ }).textContent).not.toContain('Counted once');
  });

  it('when it can’t tell, it says so and shows the entry', () => {
    page({ flow: moneyFlowOf(2000, 750, { check: [{ id: 't1', title: 'Cash for Marta', date: '2026-10-15', amount: 250, type: 'expense', currency: null }] }), transactions: [row({})] });
    const check = screen.getByTestId('flow-check');
    expect(check.textContent).toContain('To check');
    fireEvent.click(within(check).getByRole('button', { name: /Cash for Marta/ }));
    expect(askSpot).toHaveBeenCalledWith({ kind: 'transaction', id: 't1' });
    expect(screen.getAllByText('Check it isn’t a payment already on a gig.')).toHaveLength(1);
  });
});
