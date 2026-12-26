/**
 * Case 180 (feedback 12-20), Analytics' older cards: "Revenue by event type" (and the monthly
 * breakdown) summed every gig's fee in the band's symbol, a gig saved in euros included.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  rows: vi.fn(),
  rpc: vi.fn(),
  sheet: vi.fn(),
  markSent: vi.fn(),
  email: vi.fn(),
}));

// The year's gigs of the by-type card: one in dollars, one saved in euros (180).
const gigs = vi.hoisted(() => [
  { id: 'fest', event_date: '2026-11-25', status: 'completed', event_type: 'festival', currency: 'USD', fee: 1500 },
  { id: 'lyon', event_date: '2026-10-17', status: 'completed', event_type: 'festival', currency: 'EUR', fee: 2100 },
]);
vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, gte: () => chain, lte: () => chain, in: () => chain, or: () => chain, order: () => chain, limit: () => chain, then: (f: any) => Promise.resolve({ data: gigs.map(({ fee: _fee, ...g }) => g), error: null }).then(f) };
  return { supabase: { from: () => chain, rpc: mocks.rpc, functions: { invoke: vi.fn() } } };
});
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'leo', instrument: 'Guitar', profile: { full_name: 'Leo M.' } }] } }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'leo' } }) }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null }));
vi.mock('@/app/hooks/useData', () => ({ useDashboardData: () => ({ data: null, loading: false }) }));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));
vi.mock('@/app/components/dashboard/MemberStatsCard', () => ({ MemberStatsCard: () => <div data-testid="member-stats" /> }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => false }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: vi.fn(async () => ({ data: gigs.map((g) => ({ event_id: g.id, private: { fee: g.fee } })), error: null })) }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ getEventMemberMoney: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyOverviewRows: mocks.rows }));
vi.mock('@/app/components/event/QuoteSections', () => ({
  useLinkedQuote: () => ({ quote: { id: 'q-wedding', status: 'ACCEPTED' }, loading: false, error: null }),
  fetchLinkedQuote: async () => ({ id: 'q-wedding', status: 'ACCEPTED' }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: (props: any) => {
    mocks.sheet(props);
    return <div data-testid="balance-sheet">{props.quote.id}</div>;
  },
}));
vi.mock('@/app/components/money/YearEndSheet', () => ({
  YearEndSheet: (props: any) => (props.open ? <div data-testid="year-end-sheet">{props.bandId}·{props.bandName}</div> : null),
}));
vi.mock('@/lib/services/quoteLinks', () => ({ markQuoteBalanceSent: mocks.markSent, sendQuoteBalanceEmail: mocks.email }));

vi.setConfig({ testTimeout: 30_000 });

import { AnalyticsView } from '../AnalyticsView';
import { setActiveCurrency } from '@/lib/currency';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 1, 12, 0));
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.rows.mockResolvedValue({ data: null, missing: true, error: null });
  setActiveCurrency('USD', 'band-1', true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('180: revenue by event type never adds a gig in euros into dollars', () => {
  it('the festival row is the dollar gig only', async () => {
    render(<AnalyticsView onClose={() => {}} dashboardData={{ eventStats: { totalRevenue: 1500, totalEvents: 2, confirmedEvents: 2, upcomingEvents: 0, revenueChange: 0 } } as any} isAdmin />);
    const card = (await screen.findByText('Revenue by event type')).closest('div')!.parentElement!;
    await waitFor(() => expect(within(card).getByText('Festival')).toBeTruthy());
    const row = within(card).getByText('Festival').closest('li')!;
    expect(row.textContent).toContain('1 gig');
    expect(row.textContent).not.toContain('3,600');
  });
});

describe('review L4 and M3: other currencies are said, not added', () => {
  it('L4: revenue by event type says the euro gig is left out', async () => {
    render(<AnalyticsView onClose={() => {}} dashboardData={{ eventStats: { totalRevenue: 1500, totalEvents: 2, confirmedEvents: 2, upcomingEvents: 0, revenueChange: 0 } } as any} isAdmin />);
    expect((await screen.findByTestId('by-type-left-out')).textContent).toBe('Gigs in EUR are not counted here.');
  });

  it('M3: a member’s Total earned is in dollars; the euros are shown apart', async () => {
    render(
      <AnalyticsView
        onClose={() => {}}
        dashboardData={{ eventStats: { totalEvents: 2, confirmedEvents: 2, upcomingEvents: 0 }, memberStats: { totalEarned: 300, otherEarned: { EUR: 250 }, revenueChange: 0 } } as any}
        isAdmin={false}
      />,
    );
    expect(screen.getByRole('img', { name: /^Total earned: / }).getAttribute('aria-label')).toBe('Total earned: $300');
    const notes = await screen.findAllByTestId('analytics-total-other');
    // Review L7: said once, not under the headline and again under the monthly total.
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toBe('Also on gigs in other currencies: €250');
  });
});
