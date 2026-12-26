/** Review L7 of 179: with no band selected nothing will load, so Analytics must not spin forever. */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { from: () => { throw new Error('no read without a band'); }, rpc: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'leo' } }) }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null }));
vi.mock('@/app/hooks/useData', () => ({ useDashboardData: () => ({ data: null, loading: false, error: null, refetch: () => {} }) }));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));
vi.mock('@/app/components/dashboard/MemberStatsCard', () => ({ MemberStatsCard: () => null }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => false }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: vi.fn() }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ getEventMemberMoney: vi.fn() }));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyOverviewRows: vi.fn() }));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({ BalanceRequestSheet: () => null }));
vi.mock('@/app/components/money/YearEndSheet', () => ({ YearEndSheet: () => null }));
vi.setConfig({ testTimeout: 60_000 });

import { AnalyticsView } from '../AnalyticsView';

afterEach(cleanup);
const dashboard = { eventStats: { totalRevenue: 0, totalEvents: 0, confirmedEvents: 0, upcomingEvents: 0, revenueChange: 0 }, memberStats: { totalEarned: 0, revenueChange: 0 } } as any;

describe('Analytics with no band', () => {
  it('shows the empty state, not a spinner that never ends', () => {
    render(<AnalyticsView onClose={() => {}} dashboardData={dashboard} isAdmin />);
    expect(screen.queryByRole('status', { name: 'Loading your numbers' })).toBeNull();
    expect(document.querySelector('.animate-spin')).toBeNull();
    expect(screen.getByText('No booked gigs this year yet.')).toBeTruthy();
  });
});
