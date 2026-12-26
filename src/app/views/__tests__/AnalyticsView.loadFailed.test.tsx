/**
 * 179 (Dec 20 feedback): numbers that did not load are not zero. With the reads
 * failing, Analytics said "No booked gigs this year yet." with empty bars, and
 * the money overview's cards just vanished. Now it says "Couldn’t load …" with
 * Try again, and offers no action on what it could not read.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

const reads = vi.hoisted(() => ({
  rows: vi.fn(),
  events: [] as { data: unknown; error: unknown }[],
  priv: vi.fn(),
}));

const dash = vi.hoisted(() => ({ state: { data: null, loading: false, error: null, refetch: () => {} } as Record<string, unknown> }));
const gigs = vi.hoisted(() => [{ id: 'fest', event_date: '2026-11-25', status: 'completed', event_type: 'festival', currency: 'USD' }]);
vi.mock('@/lib/supabase', () => {
  const chain = (): any => {
    const c: any = {
      select: () => c,
      eq: () => c,
      gte: () => c,
      lte: () => c,
      in: () => c,
      or: () => c,
      order: () => c,
      limit: () => c,
      then: (f: any, r: any) => Promise.resolve(reads.events.shift() ?? { data: gigs, error: null }).then(f, r),
    };
    return c;
  };
  return { supabase: { from: () => chain(), rpc: vi.fn(), functions: { invoke: vi.fn() } } };
});
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] } }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'leo' } }) }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null }));
vi.mock('@/app/hooks/useData', () => ({ useDashboardData: () => dash.state }));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));
vi.mock('@/app/components/dashboard/MemberStatsCard', () => ({ MemberStatsCard: () => <div data-testid="member-stats" /> }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => false }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: reads.priv }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ getEventMemberMoney: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyOverviewRows: reads.rows }));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({ BalanceRequestSheet: () => null }));
vi.mock('@/app/components/money/YearEndSheet', () => ({ YearEndSheet: () => null }));

vi.setConfig({ testTimeout: 60_000 });

import { AnalyticsView } from '../AnalyticsView';
import { parseOverviewRows } from '@/lib/moneyOverview';
import { setActiveCurrency } from '@/lib/currency';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';

const rows = parseOverviewRows({
  gigs: [
    { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-11-25', status: 'completed', event_type: 'festival', fee: 1500, deposit_paid: true, deposit_paid_on: '2026-11-26', payment_status: 'paid', paid_on: '2026-11-26', client_name: 'Hoboken Arts Council' },
  ],
  payouts: [],
  deputies: [],
  expenses: [],
});
const failed = { message: 'TypeError: Failed to fetch' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 1, 12, 0));
  reads.rows.mockReset();
  reads.priv.mockReset();
  reads.events = [];
  dash.state = { data: null, loading: false, error: null, refetch: () => {} };
  reads.rows.mockResolvedValue({ data: rows, missing: false, error: null });
  reads.priv.mockResolvedValue({ data: [{ event_id: 'fest', private: { fee: 1500 } }], error: null });
  setActiveCurrency('USD', 'band-1', true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const dashboard = { eventStats: { totalRevenue: 13200, totalEvents: 9, confirmedEvents: 3, upcomingEvents: 1, revenueChange: 0 }, memberStats: { totalEarned: 850, revenueChange: 0 } } as any;
const open = (isAdmin = true) => render(<AnalyticsView onClose={() => {}} dashboardData={dashboard} isAdmin={isAdmin} />);
const alertWith = async (text: string) => {
  await vi.waitFor(() => expect(screen.getAllByRole('alert').some((a) => a.textContent?.includes(text))).toBe(true));
  return screen.getAllByRole('alert').find((a) => a.textContent?.includes(text))!;
};

describe('179: numbers that did not load are not zero', () => {
  it('the year’s gigs not read: “Couldn’t load your numbers” with Try again, never “No booked gigs”', async () => {
    reads.events.push({ data: null, error: failed });
    open();
    // 2.0, on a phone: the folded row says it, and opens on Try again.
    const row = await screen.findByRole('button', { name: /^Revenue by event type\s*Couldn’t load your numbers/ });
    fireEvent.click(row);
    const card = within(screen.getByTestId('money-by-type'));
    const alert = card.getByRole('alert');
    expect(card.queryByText('No booked gigs this year yet.')).toBeNull();
    expect(alert.textContent).not.toContain('Failed to fetch');
    // Try again reads them again, and the card fills in.
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await card.findByText('Festival');
    expect(card.queryByText('Couldn’t load your numbers')).toBeNull();
  });

  it('the fees not read (bw_event_private) are not zero either', async () => {
    reads.priv.mockResolvedValueOnce({ data: [], error: new Error('permission denied') });
    open();
    await alertWith('Couldn’t load your numbers');
    expect(screen.queryByText('No booked gigs this year yet.')).toBeNull();
  });

  it('a member’s monthly breakdown not read says so instead of empty bars', async () => {
    reads.events.push({ data: null, error: failed });
    open(false);
    await alertWith('Couldn’t load your numbers');
    expect(screen.queryByRole('img', { name: /^Monthly revenue, last six months/ })).toBeNull();
  });

  it('the money overview not read: its place says so, with Try again; no client actions on a failed read', async () => {
    reads.rows.mockResolvedValueOnce({ data: null, missing: false, error: new Error('boom') });
    open();
    const alert = await alertWith('Couldn’t load the money overview');
    expect(screen.queryByTestId('money-overview')).toBeNull();
    expect(screen.queryByTestId('money-owing')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ask for the balance' })).toBeNull();
    // Not "Total revenue" in its place, as if nothing had happened.
    expect(screen.queryByText('Total revenue')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('money-overview');
    expect(screen.queryByText('Couldn’t load the money overview')).toBeNull();
  });
});

describe('179 review: every figure that did not load says so', () => {
  it('the money overview not read: the money of other currencies is still said, once', async () => {
    reads.rows.mockResolvedValue({ data: null, missing: false, error: new Error('boom') });
    const other = { ...dashboard, eventStats: { ...dashboard.eventStats, otherRevenue: { EUR: 400 } } };
    render(<AnalyticsView onClose={() => {}} dashboardData={other} isAdmin />);
    await alertWith('Couldn’t load the money overview');
    await vi.waitFor(() => expect(screen.getAllByTestId('analytics-total-other')).toHaveLength(1));
  });

  it('M2: the gigs list Home reads failed: no $0 / 0 figures, “Couldn’t load your numbers” with Try again', async () => {
    const retry = vi.fn();
    const empty = { eventStats: { totalRevenue: 0, totalEvents: 0, confirmedEvents: 0, upcomingEvents: 0, revenueChange: 0 }, memberStats: { totalEarned: 0, revenueChange: 0 } } as any;
    render(<AnalyticsView onClose={() => {}} dashboardData={empty} dashboardLoad={{ failed: true, stale: false, retry }} isAdmin={false} />);
    const alert = await alertWith('Couldn’t load your numbers');
    for (const label of ['Total earned', 'Total events', 'Confirmed', 'Upcoming']) expect(screen.queryByText(label)).toBeNull();
    expect(screen.queryByText(/^Total earnings/)).toBeNull();
    expect(screen.queryByText('Your pay vs previous period')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });

  it('2.0: nothing loaded: said once, and one Try again reads it all', async () => {
    const retry = vi.fn();
    reads.rows.mockResolvedValueOnce({ data: null, missing: false, error: new Error('boom') });
    reads.events.push({ data: null, error: failed });
    render(<AnalyticsView onClose={() => {}} dashboardData={dashboard} dashboardLoad={{ failed: true, stale: false, retry }} isAdmin />);
    const alert = await alertWith('Couldn’t load the money overview');
    await vi.waitFor(() => expect(screen.queryByText('Monthly breakdown')).toBeNull());
    expect(screen.queryByText('Couldn’t load your numbers')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
    await screen.findByTestId('money-overview');
    fireEvent.click(await screen.findByRole('button', { name: /^Revenue by event type/ }));
    await screen.findByText('Festival');
  });

  it('M2: a saved copy on screen says it is a saved copy', async () => {
    render(<AnalyticsView onClose={() => {}} dashboardData={dashboard} dashboardLoad={{ failed: true, stale: true, retry: () => {} }} isAdmin={false} />);
    await screen.findByText(/^Couldn’t update\./);
    expect(screen.getByText('Total earned')).toBeTruthy();
  });

  it('M2: Analytics’ own dashboard read failing says so too', async () => {
    dash.state = { data: null, loading: false, error: new Error('boom'), refetch: vi.fn() };
    render(<AnalyticsView onClose={() => {}} isAdmin={false} />);
    await alertWith('Couldn’t load your numbers');
    expect(screen.queryByText('Total earned')).toBeNull();
  });

  it('M2: “Total earnings” is not left under a failed breakdown', async () => {
    reads.events.push({ data: null, error: failed });
    open(false);
    await alertWith('Couldn’t load your numbers');
    expect(screen.queryByText(/^Total earnings/)).toBeNull();
  });

  it('L7: while the months load, a spinner instead of $0 bars', async () => {
    reads.events.push(new Promise(() => {}) as never);
    open(false);
    expect(await screen.findByRole('status', { name: 'Loading your numbers' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: /^Monthly revenue, last six months/ })).toBeNull();
  });

  it('L8: a read that throws is a failed read, not a screen left loading', async () => {
    reads.priv.mockRejectedValueOnce(new Error('network'));
    open();
    await alertWith('Couldn’t load your numbers');
  });

  it('L9: a reload that fails under the numbers on screen says they are a saved copy', async () => {
    open();
    await screen.findByTestId('money-overview');
    reads.rows.mockResolvedValueOnce({ data: null, missing: false, error: new Error('boom') });
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    await screen.findByText(/^Couldn’t update\./);
    expect(screen.getByTestId('money-overview')).toBeTruthy();
  });
});
