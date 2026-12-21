/**
 * Block 7 review M5 (case 180): in Home > Money a gig's expense on a gig in
 * euros (a dollar band) read "-$120.00" and was added into the dollar
 * figures. It now reads in euros, and the euro money is listed apart.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/services/transactions', () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
}));

vi.setConfig({ testTimeout: 60_000 });

import { FinanceExpanded } from '../FinanceExpanded';
import type { Transaction } from '@/lib/services/transactions';
import { setActiveCurrency } from '@/lib/currency';

const train: Transaction = {
  id: '00000000-0000-0000-0000-000000000186',
  band_id: 'b1',
  title: 'Train to Lyon',
  amount: 120,
  type: 'expense',
  category: 'TRAVEL' as Transaction['category'],
  event_id: 'gig-eur',
  currency: 'EUR',
  date: '2026-10-16',
  created_at: '2026-10-16T10:00:00Z',
  updated_at: '2026-10-16T10:00:00Z',
};

beforeEach(() => setActiveCurrency('USD', 'b1', true));

describe('Money: a gig expense in another currency (review M5)', () => {
  it('reads in its gig’s currency, and its totals are listed apart from the dollars', () => {
    render(
      <FinanceExpanded
        bandId="b1"
        onClose={() => {}}
        financialStats={{
          totalIncome: 3200,
          totalExpenses: 45,
          netProfit: 3155,
          otherTotals: [{ currency: 'EUR', totalIncome: 0, totalExpenses: 120, netProfit: -120 }],
        }}
        transactions={[train]}
      />,
    );
    const row = screen.getByRole('button', { name: /Train to Lyon/ });
    expect(row.textContent).toContain('-€120.00');
    expect(row.textContent).not.toContain('$');
    const eur = screen.getByTestId('finance-other-EUR');
    expect(eur.textContent).toContain('Expenses -€120.00');
    expect(eur.textContent).toContain('Net profit -€120.00');
    expect(eur.textContent).not.toContain('$');
  });
});
