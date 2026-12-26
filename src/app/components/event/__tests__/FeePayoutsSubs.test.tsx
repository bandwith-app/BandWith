/**
 * Audit 12-15 D-15: after a sub covers a gig, Fee & payouts listed only the
 * band's members, so the band fund (and Analytics' profit) was too high by
 * the sub's fee. The booked subs now show under SUBS and come out of it.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import { FeePayoutsContent } from '../FeePayoutsContent';
import { bookedSubs } from '@/lib/services/deputies';
import { gigBandFund } from '@/lib/gigExpenses';

afterEach(cleanup);
const money = (n: number) => `$${n.toFixed(2)}`;

describe('booked subs in the band fund', () => {
  it('bookedSubs keeps only the booked request (the first yes) with its offered fee', () => {
    const subs = bookedSubs([
      { id: 'a', status: 'available', deputy_name: 'Alex Rivera', role: 'Bass', fee_offered: 150 },
      { id: 'b', status: 'cancelled', deputy_name: 'Bea Kim', role: 'Bass', fee_offered: 150 },
      { id: 'c', status: 'pending', deputy_name: 'Cal Ortiz', role: 'Keys', fee_offered: 120 },
      { id: 'd', status: 'available', deputy_name: 'Dee Park', role: null, fee_offered: null },
    ] as never);
    expect(subs).toEqual([
      { id: 'a', name: 'Alex Rivera', role: 'Bass', fee: 150 },
      { id: 'd', name: 'Dee Park', role: null, fee: 0 },
    ]);
    // A 1,000 fee, 600 to members, the 150 sub: 250 left, not 400.
    expect(gigBandFund(1000, 600 + subs.reduce((n, s) => n + s.fee, 0), [])).toBe(250);
  });

  it('admins see the sub under SUBS, and the band fund says where the money went', () => {
    render(
      <FeePayoutsContent
        isAdmin
        feeLabel="Band fee"
        feeValue="$1,000"
        members={[{ userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Drums', status: 'confirmed', fee: 600 } as never]}
        bandFund={250}
        bandFundPct={25}
        paidSupported={false}
        formatMoney={money}
        subs={[{ id: 'a', name: 'Alex Rivera', role: 'Bass', fee: 150 }]}
      />,
    );
    const block = screen.getByTestId('gig-subs');
    expect(within(block).getByText('SUBS · 1 · $150.00')).toBeTruthy();
    expect(within(block).getByText('Alex Rivera')).toBeTruthy();
    expect(within(block).getByText('Sub · Bass')).toBeTruthy();
    expect(within(block).getByText('−$150.00')).toBeTruthy();
    expect(within(block).getByText('Pay subs outside the app. Their fee comes out of the band fund.')).toBeTruthy();
    expect(screen.getByText('Band fund (25%)')).toBeTruthy();
  });

  it('a sub, a musician with no fee: the words, never "−$0"', () => {
    render(
      <FeePayoutsContent
        isAdmin
        feeLabel="Band fee"
        feeValue="$1,000"
        members={[{ userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Drums', status: 'confirmed', fee: 0 } as never]}
        bandFund={1000}
        bandFundPct={100}
        paidSupported
        formatMoney={money}
        subs={[{ id: 'd', name: 'Dee Park', role: null, fee: 0 }]}
      />,
    );
    const block = screen.getByTestId('gig-subs');
    expect(within(block).getByText('No fee set')).toBeTruthy();
    expect(within(block).getByText('SUBS · 1')).toBeTruthy();
    expect(screen.getAllByText('No fee set')).toHaveLength(2);
    expect(document.body.textContent).not.toContain('$0');
  });

  it('members never see the subs (or their fee)', () => {
    render(
      <FeePayoutsContent
        isAdmin={false}
        feeLabel="Your assigned fee"
        feeValue="$600"
        members={[{ userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Drums', status: 'confirmed', fee: 600 } as never]}
        bandFund={250}
        bandFundPct={25}
        paidSupported={false}
        formatMoney={money}
        subs={[{ id: 'a', name: 'Alex Rivera', role: 'Bass', fee: 150 }]}
      />,
    );
    expect(screen.queryByTestId('gig-subs')).toBeNull();
    expect(screen.queryByText(/Alex Rivera|\$150/)).toBeNull();
  });
});
