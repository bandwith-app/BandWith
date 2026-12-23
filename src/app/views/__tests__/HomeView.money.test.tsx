/**
 * UX audit 12-15 (D-1 / A-7 / D-9 / A-1): a member follows their own pay from
 * Home in one tap, and the admin's REVENUE is the band's money only.
 *
 * Before: the member tiles UPCOMING PAY / TOTAL EARNED were plain divs (no
 * tap), "You're owed $300 · Open" opened the gig's fee sheet, and nothing on
 * Home said that the admin's REVENUE left out their personal gigs.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const role = { isAdmin: false };
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: role.isAdmin, selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => ({ isAdmin: role.isAdmin, selectedBand: { id: 'b1', name: 'Velvet Static' } }),
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({ useGigReadiness: () => null }));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: ({ nextGig }: { nextGig: { currency?: string | null } | null }) => <i data-testid="desk-currency">{nextGig?.currency}</i>,
}));
// A member owed $300 for the Hoboken wedding.
vi.mock('@/app/hooks/usePayoutsDue', () => ({
  usePayoutsStatus: () => ({
    due: [{ eventId: 'wedding', title: 'Hoboken wedding', date: '2026-12-06', total: 300, payouts: [{ userId: 'u1', fee: 300 }], locked: false }],
    awaiting: [],
  }),
}));

import { HomeView } from '../HomeView';
import { setActiveCurrency } from '@/lib/currency';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  role.isAdmin = false;
});

const renderHome = (props: Record<string, unknown>) =>
  render(
    <HomeView
      selectedBand={{ id: 'b1', name: 'Velvet Static' } as any}
      expandedCard={null as any}
      setExpandedCard={() => {}}
      upcomingRehearsals={[]}
      currentRehearsal={null}
      onRehearsalClick={() => {}}
      isHidden={false}
      currentUserId="u1"
      eventMembersMap={{}}
      onSelectEvent={() => {}}
      {...(props as any)}
    />,
  );

describe('Home money', () => {
  it('member: both pay tiles open My money', () => {
    const onOpenMyMoney = vi.fn();
    renderHome({
      isAdmin: false,
      onOpenMyMoney,
      dashboardData: { upcomingEvents: [], recentQuotes: [], memberStats: { totalEarned: 1200, confirmedFee: 300, pendingFee: 0, revenueChange: 0, confirmedCount: 1, year: 2026 } },
    });
    fireEvent.click(screen.getByRole('button', { name: /PAY COMING UP/ }));
    fireEvent.click(screen.getByRole('button', { name: /PLAYED · 2026/ }));
    expect(onOpenMyMoney).toHaveBeenCalledTimes(2);
  });

  it("member: \"You're owed\" opens My money on that gig, not the gig's fee sheet", () => {
    const onOpenMyMoney = vi.fn();
    const onReviewPayouts = vi.fn();
    renderHome({
      isAdmin: false,
      onOpenMyMoney,
      onReviewPayouts,
      dashboardData: { upcomingEvents: [], recentQuotes: [], memberStats: null },
    });
    const row = screen.getByText(/You're owed/).closest('li') ?? document.body;
    fireEvent.click(Array.from(row.querySelectorAll('button')).find((b) => /Open/.test(b.textContent || ''))!);
    expect(onOpenMyMoney).toHaveBeenCalledWith('wedding', '2026-12-06');
    expect(onReviewPayouts).not.toHaveBeenCalled();
  });

  it('admin: the year’s fees are Booked and open Analytics; personal gigs are apart', () => {
    role.isAdmin = true;
    const onQuickAction = vi.fn();
    renderHome({
      onQuickAction,
      isAdmin: true,
      dashboardData: {
        upcomingEvents: [],
        recentQuotes: [],
        eventStats: { totalEvents: 1, confirmedEvents: 1, totalRevenue: 2400, upcomingEvents: 1, personalRevenue: 400 },
        quoteStats: { totalQuotes: 0, pendingQuotes: 0, acceptedQuotes: 0, totalPipeline: 0, acceptedRevenue: 0 },
      },
    });
    expect(screen.getByTestId('home-personal-revenue').textContent).toMatch(/400\. Not in this total/);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`BOOKED · ${new Date().getFullYear()}`) }));
    expect(onQuickAction).toHaveBeenCalledWith('View Analytics');
  });

  // Codex delta 12-17 (M1): a USD band's euros are never added into REVENUE; they show apart, in euros.
  it('admin: a gig in another currency is shown apart, in its own currency', () => {
    role.isAdmin = true;
    renderHome({
      isAdmin: true,
      dashboardData: {
        upcomingEvents: [],
        recentQuotes: [],
        eventStats: { totalEvents: 2, confirmedEvents: 0, totalRevenue: 1000, upcomingEvents: 0, otherRevenue: { EUR: 1000, GBP: 250.5 } },
        quoteStats: { totalQuotes: 0, pendingQuotes: 0, acceptedQuotes: 0, totalPipeline: 0, acceptedRevenue: 0 },
      },
    });
    expect(screen.getByTestId('home-other-currencies').textContent).toBe('Not in the totals above, in other currencies: €1,000 · £250.50.');
  });

  it('member: the same for their own pay; nothing when all of it is in the band’s currency', () => {
    renderHome({
      isAdmin: false,
      dashboardData: { upcomingEvents: [], recentQuotes: [], memberStats: { totalEarned: 250, confirmedFee: 0, pendingFee: 0, revenueChange: 0, confirmedCount: 0, year: 2026, otherPay: { EUR: 200 } } },
    });
    expect(screen.getByTestId('home-other-currencies').textContent).toMatch(/€200\.$/);
    cleanup();
    renderHome({
      isAdmin: false,
      dashboardData: { upcomingEvents: [], recentQuotes: [], memberStats: { totalEarned: 250, confirmedFee: 0, pendingFee: 0, revenueChange: 0, confirmedCount: 0, year: 2026, otherPay: {} } },
    });
    expect(screen.queryByTestId('home-other-currencies')).toBeNull();
  });

  describe('a fee in the gig’s own currency', () => {
    const day = (n: number) => {
      const d = new Date(Date.now() + n * 86_400_000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const dates = (over: Record<string, unknown>) =>
      ['lyon', 'nice'].map((id, i) => ({ id, title: `Festival ${id}`, status: 'confirmed', event_type: 'festival', band_id: 'b1', event_date: day(3 + i), fee: 900, currency: 'EUR', ...over }));
    /** The next gig's card, and the row of the one after. */
    const seen = (isAdmin: boolean, over: Record<string, unknown> = {}) => {
      role.isAdmin = isAdmin;
      setActiveCurrency('USD');
      renderHome({ isAdmin, userFeeMap: { lyon: 200, nice: 200 }, dashboardData: { upcomingEvents: dates(over), recentQuotes: [], memberStats: null } });
      const card = screen.getByTestId('next-up').textContent!;
      const row = screen.getByText('Festival nice').closest('button, li')!.textContent!;
      // The Duo's band desk, half folded.
      const desk = screen.getByTestId('desk-currency').textContent;
      cleanup();
      return { card, row, desk };
    };
    afterEach(() => setActiveCurrency('EUR'));

    it('a euro gig of a dollar band: €200, on the card and in the list', () => {
      const { card, row } = seen(false);
      expect(card).toContain('Your fee €200');
      expect(row).toContain('€200');
      expect(card + row).not.toContain('$');
      expect(seen(true)).toMatchObject({ row: expect.stringContaining('€900'), desk: 'EUR' });
    });
    it('none saved, or a personal gig (its column can be the old default): the band’s', () => {
      expect(seen(false, { currency: null })).toMatchObject({ card: expect.stringContaining('Your fee $200'), row: expect.stringContaining('$200') });
      expect(seen(false, { band_id: null })).toMatchObject({ card: expect.stringContaining('Your fee $200'), row: expect.stringContaining('$200') });
    });
  });
});
