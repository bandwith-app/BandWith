/**
 * Dec 20 feedback 87/303 on Home: a failed events read showed "No upcoming
 * dates" (and its New gig invitation); a saved copy showed with no word.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

const role = { isAdmin: true, members: 1 };
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({
    isAdmin: role.isAdmin,
    selectedBand: { id: 'b1', name: 'Velvet Static', members: Array.from({ length: role.members }, (_, i) => ({ id: `m${i}` })) },
    bands: [],
  }),
  useOptionalBand: () => ({ isAdmin: role.isAdmin, selectedBand: { id: 'b1', name: 'Velvet Static' } }),
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({ useGigReadiness: () => null }));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: () => null,
}));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));
// A new band: no songs yet, and three invites out.
vi.mock('@/app/components/home/GetStarted', async (orig) => ({
  ...(await orig<typeof import('@/app/components/home/GetStarted')>()),
  useBandSongCount: (_id: unknown, on: boolean) => (on ? 0 : null),
}));
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/invitations')>()),
  listBandInvitations: async () => ({
    unavailable: false,
    invites: [{ status: 'waiting' }, { status: 'waiting' }, { status: 'waiting' }, { status: 'expired' }],
  }),
}));

import { HomeView } from '../HomeView';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  role.isAdmin = true;
  role.members = 1;
});

const today = (() => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
})();
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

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
      onQuickAction={() => {}}
      {...(props as any)}
    />,
  );

describe('Home, Next up when the events did not load (87, 303)', () => {
  it('no copy: "Couldn’t load your dates" with Try again, not "No upcoming dates"', () => {
    role.members = 4;
    const retry = vi.fn();
    renderHome({
      isAdmin: true,
      eventsLoadFailed: true,
      onRetryEvents: retry,
      dashboardData: { upcomingEvents: [], recentQuotes: [], eventStats: { totalRevenue: 0, confirmedEvents: 0 } },
    });
    expect(screen.queryByText('No upcoming dates')).toBeNull();
    const alert = screen.getAllByRole('alert').find((a) => a.textContent?.includes('Couldn’t load your dates')) as HTMLElement;
    expect(alert).toBeTruthy();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('a saved copy: Next up shows it and says how old it is', () => {
    role.members = 4;
    renderHome({
      isAdmin: true,
      eventsLoadFailed: true,
      eventsStaleSince: Date.now() - 3 * 3600 * 1000,
      onRetryEvents: () => {},
      dashboardData: {
        recentQuotes: [],
        eventStats: { totalRevenue: 0, confirmedEvents: 1 },
        upcomingEvents: [{ id: 'g1', title: 'Rooftop Session', event_date: today, status: 'confirmed', band_id: 'b1' }],
      },
    });
    expect(screen.getAllByText('Rooftop Session').length).toBeGreaterThan(0);
    expect(document.querySelector('[data-bw-stale-copy]')?.textContent).toMatch(/Couldn’t update\. Saved copy from/);
  });
});
