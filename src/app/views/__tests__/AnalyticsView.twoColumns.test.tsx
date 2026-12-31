/**
 * Money on two columns: a row says what is known, never a zero or "none" for what is not read, and what was asked
 * for from elsewhere opens once.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const reads = vi.hoisted(() => ({
  rows: vi.fn(),
  events: [] as { data: unknown; error: unknown }[],
  priv: vi.fn(),
}));

const dash = vi.hoisted(() => ({ state: { data: null, loading: false, error: null, refetch: () => {} } as Record<string, unknown> }));
const gigs = vi.hoisted(() => [{ id: 'fest', event_date: '2026-11-25', status: 'completed', event_type: 'festival', currency: 'USD' }]);
const statement = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/services/payouts', async (real) => ({ ...(await real<Record<string, unknown>>()), getMemberStatement: statement.get }));
vi.mock('@/app/components/bw/HubLayout', async (real) => ({ ...(await real<Record<string, unknown>>()), useHubShell: () => 'rail' }));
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
      maybeSingle: async () => ({ data: null, error: null }),
      then: (f: any, r: any) => Promise.resolve(reads.events.shift() ?? { data: gigs, error: null }).then(f, r),
    };
    return c;
  };
  return { supabase: { from: () => chain(), rpc: vi.fn(), functions: { invoke: vi.fn() } } };
});
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] } }), useOptionalBand: () => null }));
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
  statement.get.mockReset().mockResolvedValue({ data: [], error: null });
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
const page = (props: Partial<React.ComponentProps<typeof AnalyticsView>> = {}) => <AnalyticsView onClose={() => {}} dashboardData={dashboard} isAdmin {...props} />;
const row = async (id: string) => (await screen.findByTestId(`money-row-${id}`)) as HTMLElement;

describe('Money on two columns', () => {
  it('My money not read: its row says so, and its page tries again', async () => {
    statement.get.mockResolvedValue({ data: null, error: failed });
    render(page());
    await vi.waitFor(async () => expect((await row('mine')).textContent).toContain('Not loaded'));
    fireEvent.click(await row('mine'));
    statement.get.mockResolvedValue({ data: [], error: null });
    const asked = statement.get.mock.calls.length;
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await vi.waitFor(() => expect(statement.get.mock.calls.length).toBeGreaterThan(asked));
    await vi.waitFor(async () => expect((await row('mine')).textContent).not.toContain('Not loaded'));
  });

  it('the overview not read: This year says so, not another figure under its name', async () => {
    reads.rows.mockResolvedValue({ data: null, missing: false, error: new Error('boom') });
    render(page());
    await vi.waitFor(async () => expect((await row('year')).textContent).toContain('Not loaded'));
    expect((await row('year')).textContent).not.toContain('Total revenue');
    // It is what stands open: why, with Try again.
    expect((await row('year')).getAttribute('aria-current')).toBe('true');
    expect(document.body.textContent).toContain('Couldn’t load the money overview');
  });

  it('the kinds of gig still loading: no "No booked gigs this year yet."', async () => {
    let answer: (v: unknown) => void = () => {};
    reads.priv.mockImplementation(() => new Promise((done) => { answer = done; }));
    render(page());
    const types = await row('types');
    expect(types.textContent).not.toContain('No booked gigs');
    answer({ data: [{ event_id: 'fest', private: { fee: 1500 } }], error: null });
    await vi.waitFor(async () => expect((await row('types')).textContent).toContain('Festival'));
  });

  it('Money flow asked for from elsewhere is picked, once; another row then lets it go', async () => {
    const onFlow = vi.fn();
    const onAsked = vi.fn();
    const ask = { part: 'flow' as const };
    const { rerender } = render(page({ onFlow, onAsked, ask }));
    await vi.waitFor(() => expect(onAsked).toHaveBeenCalledTimes(1));
    rerender(page({ onFlow, onAsked, ask: null }));
    await vi.waitFor(() => expect(onFlow).toHaveBeenLastCalledWith(true));
    fireEvent.click(await row('year'));
    await vi.waitFor(() => expect(onFlow).toHaveBeenLastCalledWith(false));
    expect(onAsked).toHaveBeenCalledTimes(1);
  });
});
