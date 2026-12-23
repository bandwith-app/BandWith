/**
 * UX audit 12-15, Home (A-5, A-6, A-9, A-11, A-12, W-4).
 *
 * Before: a new band read "Get started · 0 of 3" right above "You're all
 * caught up" and four zero tiles; "Invite the band" kept its lime Invite after
 * the invites went out; on gig day Your turn pushed Next up below the fold;
 * Follow up on a quiet quote opened the quotes list; the band tiles were grey
 * placeholder bars named differently from the menu.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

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

describe('Home, 12-15', () => {
  it('a new band: Get started without "all caught up" or zero tiles; sent invites are said', async () => {
    renderHome({ isAdmin: true, dashboardData: { upcomingEvents: [], recentQuotes: [], eventStats: { totalRevenue: 0, confirmedEvents: 0 } } });
    expect(screen.getByTestId('get-started')).toBeTruthy();
    expect(screen.queryByText('You’re all caught up')).toBeNull();
    expect(screen.queryByText(/^BOOKED/)).toBeNull();
    await waitFor(() => expect(screen.getByText('3 invites sent · waiting for them to join')).toBeTruthy());
    const more = screen.getByRole('button', { name: 'Invite more: Invite the band' });
    expect(more.className).not.toMatch(/bg-accent/);
  });

  it('gig day: Next up comes before Your turn on one column', () => {
    role.members = 4;
    renderHome({
      isAdmin: false,
      dashboardData: {
        recentQuotes: [],
        memberStats: { totalEarned: 0, confirmedFee: 0, pendingFee: 0, confirmedCount: 1, year: 2026 },
        upcomingEvents: [
          { id: 'tonight', title: 'Brooklyn Bowl', event_date: today, status: 'confirmed', band_id: 'b1' },
          { id: 'next', title: 'Hoboken wedding', event_date: '2099-06-01', status: 'confirmed', band_id: 'b1' },
        ],
      },
      eventMembersMap: { next: [{ name: 'Me', userId: 'u1', status: 'pending' }] },
    });
    const next = screen.getByText('Next up');
    const turn = screen.getByTestId('your-turn');
    expect(next.compareDocumentPosition(turn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Follow up on a quiet quote opens that quote', () => {
    role.members = 4;
    const onOpenQuote = vi.fn();
    renderHome({
      isAdmin: true,
      onOpenQuote,
      dashboardData: {
        eventStats: { totalRevenue: 0, confirmedEvents: 0 },
        upcomingEvents: [{ id: 'g', title: 'Gig', event_date: '2099-01-01', status: 'confirmed', band_id: 'b1' }],
        recentQuotes: [{ id: 'q-kessler', status: 'sent', client_name: 'Kessler', event_name: 'Kessler wedding', sent_at: daysAgo(9) }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Follow up:/ }));
    expect(onOpenQuote).toHaveBeenCalledWith('q-kessler');
  });

  it('band tiles: one live line each, the menu’s names, no placeholder bars', () => {
    role.members = 4;
    renderHome({
      isAdmin: true,
      dashboardData: {
        eventStats: { totalRevenue: 0, confirmedEvents: 0 },
        upcomingEvents: [{ id: 'g', title: 'Gig', event_date: '2099-01-01', status: 'confirmed', band_id: 'b1' }],
        recentQuotes: [],
      },
      assetCounts: {
        repertoire: 19,
        inventory: 6,
        documents: 2,
        templates: 3,
        status: { songsReady: 18, songsLearning: 1, gearRepair: 1, gearMissing: 0, contractsToSign: 0, contractsDraft: 0, tasksDue: 0, tasksOverdue: 0 },
      },
    });
    expect(screen.getByRole('heading', { name: 'Band tools' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Repertoire.*19 songs · 18 ready · 1 learning/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Members.*4 members/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Gear.*6 items · 1 in repair/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Contracts & docs/ })).toBeTruthy();
    expect(screen.queryByText('Gear list')).toBeNull();
  });
});
