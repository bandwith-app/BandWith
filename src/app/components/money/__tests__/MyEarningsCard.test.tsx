/**
 * 2.0: the viewer's own part of the Money page: what the band still owes them and what
 * their gigs of the year are worth, from their own rows only. A failed read never says $0.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ statement: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/payouts', async (orig) => ({ ...(await orig<typeof import('@/lib/services/payouts')>()), getMemberStatement: mocks.statement }));
vi.mock('../MyMoneySheet', () => ({ MyMoneySheet: ({ open }: { open: boolean }) => (open ? <div data-testid="my-money" /> : null) }));

import { MyEarningsCard, useMyEarnings } from '../MyEarningsCard';
import type { StatementRow } from '@/lib/payouts';
import { setActiveCurrency } from '@/lib/currency';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';

const gig = (over: Partial<StatementRow>): StatementRow => ({ eventId: 'e', title: 'Rooftop Session', date: '2026-11-07', venue: null, fee: 300, paidAt: null, method: null, paidOn: null, note: null, currency: 'USD', ...over });
const Mine = () => <MyEarningsCard bandId="b1" bandName="Velvet Static" userId="u-leo" name="Leo M." today="2026-11-16" mine={useMyEarnings({ bandId: 'b1', userId: 'u-leo', today: '2026-11-16' })} />;
const show = () => render(<Mine />);

beforeEach(() => {
  mocks.statement.mockReset();
  setActiveCurrency('USD', 'b1', true);
});
afterEach(cleanup);

describe('MyEarningsCard', () => {
  it('everything owed, of any year (F2), and what this year’s gigs are worth', async () => {
    mocks.statement.mockResolvedValue({ data: [gig({ eventId: 'old', date: '2025-12-22', fee: 100 }), gig({ eventId: 'a' }), gig({ eventId: 'b', fee: 250.5 }), gig({ eventId: 'c', date: '2027-01-02' })], error: null });
    show();
    const card = await screen.findByTestId('money-mine');
    expect(mocks.statement).toHaveBeenCalledWith('b1', 'u-leo', '1900-01-01', '2999-12-31');
    expect(card.textContent).toContain('Owed to you$650.50');
    expect(card.textContent).toContain('$550.50 from gigs played in 2026');
    expect(card.textContent).not.toMatch(/\bpay\b/i);
    fireEvent.click(screen.getByRole('button', { name: /My money/ }));
    expect(screen.getByTestId('my-money')).toBeTruthy();
  });

  it('a failed read says so with Try again, never $0', async () => {
    mocks.statement.mockResolvedValueOnce({ data: [], error: new Error('Failed to fetch') });
    show();
    expect(await screen.findByText('Couldn’t load your numbers')).toBeTruthy();
    expect(document.body.textContent).not.toContain('$0');
    mocks.statement.mockResolvedValue({ data: [gig({})], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await screen.findByTestId('money-mine')).textContent).toContain('$300');
  });

  it('a payout marked meanwhile: read again', async () => {
    mocks.statement.mockResolvedValue({ data: [gig({})], error: null });
    show();
    await screen.findByTestId('money-mine');
    await act(async () => { window.dispatchEvent(new Event(PAYOUTS_CHANGED)); });
    expect(mocks.statement).toHaveBeenCalledTimes(2);
  });
});
