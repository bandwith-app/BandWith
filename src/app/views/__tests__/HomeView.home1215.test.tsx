/**
 * UX audit 12-15, Home (A-5, A-6, A-9, A-11, A-12, W-4).
 *
 * Before: a new band read "Get started · 0 of 3" right above "You're all
 * caught up" and four zero tiles; "Invite the band" kept its lime Invite after
 * the invites went out; on gig day Your turn pushed Next up below the fold;
 * Remind on a quiet quote opened the quotes list; the band tiles were grey
 * placeholder bars named differently from the menu.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

const role = { isAdmin: true, members: 1, admins: 1 };
const kept = vi.hoisted(() => ({ drafts: [] as unknown[] }));
vi.mock('@/lib/wizardDrafts', async (orig) => ({ ...(await orig<Record<string, unknown>>()), useEventDrafts: () => kept.drafts }));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({
    isAdmin: role.isAdmin,
    selectedBand: { id: 'b1', name: 'Velvet Static', members: Array.from({ length: role.members }, (_, i) => ({ id: `m${i}`, user_id: i === 0 ? 'u1' : `o${i}`, role: i < role.admins ? 'admin' : 'member' })) },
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
import { takeInviteSheetRequest } from '@/app/components/notifications/InviteNoticeActions';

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

  // People walk 12-27, A2: "Send the band code or an email", and then a page with another button to find.
  it('Invite the band asks for the link to share, not for the page of members alone', async () => {
    const onQuickAction = vi.fn();
    renderHome({ isAdmin: true, onQuickAction, dashboardData: { upcomingEvents: [], recentQuotes: [], eventStats: { totalRevenue: 0, confirmedEvents: 0 } } });
    fireEvent.click(await screen.findByRole('button', { name: /: Invite the band$/ }));
    expect(onQuickAction).toHaveBeenCalledWith('Band Members');
    expect(takeInviteSheetRequest()).toBe(true);
  });

  it('a new band has one lime button: its next step, the first date once the invites are out (2.0)', async () => {
    renderHome({ isAdmin: true, onCreateGig: () => {}, onCreateQuote: () => {}, dashboardData: { upcomingEvents: [], recentQuotes: [], eventStats: { totalRevenue: 0, confirmedEvents: 0 } } });
    await waitFor(() => expect(screen.getByText('3 invites sent · waiting for them to join')).toBeTruthy());
    expect(screen.queryByTestId('next-up-empty')).toBeNull();
    const lime = screen.getAllByRole('button').filter((b) => /(^| )bg-accent( |$)/.test(b.className));
    expect(lime.map((b) => b.getAttribute('aria-label'))).toEqual([expect.stringMatching(/: Add (your songs|your first date)$/)]);
  });

  it('alone, with no date yet: a gig to add, on a phone too; no band named, no zeros (2.0)', () => {
    const onCreateGig = vi.fn();
    renderHome({ isAdmin: false, isSolo: true, onCreateGig, dashboardData: { upcomingEvents: [], recentQuotes: [], memberStats: { totalEarned: 0, confirmedFee: 0, pendingFee: 0, confirmedCount: 0, year: 2026 } } });
    expect(screen.queryByText(/The band hasn’t added/)).toBeNull();
    expect(screen.queryByText('Numbers')).toBeNull();
    expect(screen.queryByTestId('home-numbers')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New personal gig' }));
    expect(onCreateGig).toHaveBeenCalledTimes(1);
  });

  it('alone under "Start here": the first date is asked once, no empty Next up under it (2.0)', () => {
    renderHome({ isAdmin: false, isSolo: true, startHere: true, onCreateGig: () => {}, dashboardData: { upcomingEvents: [], recentQuotes: [], memberStats: { totalEarned: 0, confirmedFee: 0, pendingFee: 0, confirmedCount: 0, year: 2026 } } });
    expect(screen.queryByText('Next up')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New personal gig' })).toBeNull();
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

  it('the band tools have the Band page’s names, and To-dos counts what is due, never the ready lists (2.0)', () => {
    role.members = 4;
    const base = {
      isAdmin: true,
      dashboardData: {
        eventStats: { totalRevenue: 0, confirmedEvents: 0 },
        upcomingEvents: [{ id: 'g', title: 'Gig', event_date: '2099-01-01', status: 'confirmed', band_id: 'b1' }],
        recentQuotes: [],
      },
    };
    const counts = { repertoire: 19, inventory: 16, documents: 3, templates: 0 };
    const { unmount } = renderHome({ ...base, assetCounts: { ...counts, status: { tasksDue: 1 } } });
    const tools = screen.getByTestId('band-tools');
    expect(within(tools).getByRole('button', { name: /^Gear: 16 items/ })).toBeTruthy();
    expect(within(tools).getByRole('button', { name: /^To-dos: 1 due this week/ })).toBeTruthy();
    expect(tools.textContent).not.toMatch(/Gear & inventory|To-do lists|Set up/);
    unmount();
    renderHome({ ...base, assetCounts: { ...counts, status: {}, unread: ['TEMPLATES'] } });
    expect(within(screen.getByTestId('band-tools')).getByRole('button', { name: /^To-dos$/ })).toBeTruthy();
  });

  it('Remind on a quiet quote opens that quote', () => {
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
    fireEvent.click(screen.getByRole('button', { name: /^Remind:/ }));
    expect(onOpenQuote).toHaveBeenCalledWith('q-kessler', expect.objectContaining({ step: 'remind' }));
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

  // Owner, 12-23: Band tools is where a new band is set up. It was loose text in
  // three narrow columns, and an empty tool only said "0 songs".
  const EMPTY = { songsReady: 0, songsLearning: 0, gearRepair: 0, gearMissing: 0, contractsToSign: 0, contractsDraft: 0, tasksDue: 0, tasksOverdue: 0 };
  const booked = { eventStats: { totalRevenue: 0, confirmedEvents: 0 }, recentQuotes: [], upcomingEvents: [{ id: 'g', title: 'Gig', event_date: '2099-01-01', status: 'confirmed', band_id: 'b1' }] };
  const none = { repertoire: 0, inventory: 0, documents: 0, templates: 0, status: EMPTY };
  const tools = () => within(screen.getByTestId('band-tools'));

  it('an empty tool says what it is for and Set up opens it; the count of what is ready', () => {
    const onQuickAction = vi.fn();
    renderHome({ isAdmin: true, onQuickAction, dashboardData: booked, assetCounts: { ...none, inventory: 1 } });
    expect(tools().getByText('1 of 4 set up')).toBeTruthy();
    expect(tools().getByText('Set these up once. Every gig and rehearsal uses them.')).toBeTruthy();
    expect(tools().getByRole('button', { name: /^Gear.*1 item · All in order$/ })).toBeTruthy();
    fireEvent.click(tools().getByRole('button', { name: /^Repertoire.*The songs you play, with keys and lyrics.*Set up$/ }));
    expect(onQuickAction).toHaveBeenCalledWith('Setlist & Repertoire');
  });

  it('under Get started, one count only', () => {
    renderHome({ isAdmin: true, dashboardData: { ...booked, upcomingEvents: [] }, assetCounts: none });
    expect(screen.getByTestId('get-started')).toBeTruthy();
    expect(screen.queryByText(/set up$/)).toBeNull();
    // Songs, members, gear, contracts. The to-dos come with the dates.
    expect(tools().getAllByText('Set up')).toHaveLength(4);
  });

  it('a count that could not be read is not an empty tool', () => {
    renderHome({ isAdmin: true, dashboardData: booked, assetCounts: { ...none, unread: ['REPERTOIRE', 'INVENTORY', 'DOCUMENTS', 'TEMPLATES'] } });
    expect(tools().getByRole('button', { name: 'Repertoire' })).toBeTruthy();
    expect(tools().getAllByText('Set up')).toHaveLength(1); // Members: known, only the admin
    expect(tools().queryByText(/of 4 set up/)).toBeNull();
    cleanup();
    renderHome({ isAdmin: true, dashboardData: booked, assetCounts: undefined });
    expect(tools().getByRole('button', { name: 'Repertoire' })).toBeTruthy();
  });

  it('once the band has songs and people, no count and no reason to set up', () => {
    role.members = 4;
    renderHome({ isAdmin: true, dashboardData: booked, assetCounts: { ...none, repertoire: 1, status: { ...EMPTY, songsReady: 1 } } });
    expect(tools().queryByText(/of 4 set up/)).toBeNull();
    expect(tools().queryByText(/Set these up once/)).toBeNull();
    expect(tools().getByRole('button', { name: /^Repertoire.*1 song · All ready$/ })).toBeTruthy();
    expect(tools().getAllByText('Set up')).toHaveLength(2);
  });

  it('one person who plays alone, with songs and dates, is not told to set the band up for ever', () => {
    renderHome({ isAdmin: true, dashboardData: booked, assetCounts: { ...none, repertoire: 12 } });
    expect(tools().queryByText(/Set these up once/)).toBeNull();
    expect(tools().queryByText(/of 4 set up/)).toBeNull();
  });

  it.each([[true], [false]])('a date I said no to is never mine: not Next up, not Coming up (admin %s)', (isAdmin) => {
    role.isAdmin = isAdmin;
    role.members = 4;
    const ev = (id: string, title: string, event_date: string) => ({ id, title, event_date, status: 'confirmed', band_id: 'b1' });
    const mine = (status: string) => [{ name: 'Me', userId: 'u1', status }, { name: 'Nora', userId: 'u2', status: 'confirmed' }];
    renderHome({
      isAdmin,
      dashboardData: { recentQuotes: [], upcomingEvents: [ev('a', 'Said no', today), ev('b', 'My gig', '2099-05-01'), ev('c', 'Said no later', '2099-05-02'), ev('d', 'Also mine', '2099-05-03')] },
      eventMembersMap: { a: mine('declined'), b: mine('confirmed'), c: mine('declined'), d: mine('confirmed') },
    });
    expect(within(screen.getByTestId('next-up')).getByText('My gig')).toBeTruthy();
    expect(within(screen.getByTestId('coming-up')).getByText('Also mine')).toBeTruthy();
    expect(screen.queryByText(/^Said no/)).toBeNull();
  });

  it('members read: no Set up, no Contracts, no Analytics', () => {
    role.isAdmin = false;
    role.members = 4;
    renderHome({ isAdmin: false, dashboardData: booked, assetCounts: none });
    expect(tools().queryByText('Set up')).toBeNull();
    // 2.0: on a phone the tools are tiles; each one still says it is empty to a screen reader, and its page says it to everyone.
    expect(tools().getAllByRole('button', { name: /: Nothing here yet$/ })).toHaveLength(2);
    expect(tools().queryByRole('button', { name: /Contracts|Analytics/ })).toBeNull();
  });
});

describe('who sees the drafts', () => {
  beforeEach(() => void (kept.drafts = [gigDraft]));
  afterEach(() => void (kept.drafts = []));
  const gigDraft = { id: 'd1', eventType: 'gig', title: 'Harbor party', savedAt: '2026-12-20T10:00:00Z' };
  const quote = { id: 'q1', status: 'draft', client_name: 'Kessler', event_name: 'Kessler wedding' };
  it('a gig still being written is only mine', () => {
    renderHome({ isAdmin: true, dashboardData: { upcomingEvents: [], recentQuotes: [] } });
    expect(screen.getByText(/Only you can see these/)).toBeTruthy();
  });
  it('one admin: no word of other admins', () => {
    role.members = 3;
    renderHome({ isAdmin: true, dashboardData: { upcomingEvents: [], recentQuotes: [quote] } });
    expect(screen.queryByText(/other admins/)).toBeNull();
    expect(screen.getByText(/^Of a quote with a date/)).toBeTruthy();
    expect(screen.queryByText(/Only you can see these/)).toBeNull();
    role.members = 1;
  });
  it('a quote is seen by the other admins too, and it says so', () => {
    role.members = 3;
    role.admins = 3;
    renderHome({ isAdmin: true, dashboardData: { upcomingEvents: [], recentQuotes: [quote] } });
    expect(screen.getByText(/The band’s other admins see the quotes too/)).toBeTruthy();
    expect(screen.queryByText(/Only you can see these/)).toBeNull();
    role.members = 1;
    role.admins = 1;
  });
});
