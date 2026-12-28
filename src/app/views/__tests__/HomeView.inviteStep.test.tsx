// 22 of 60 new accounts never got a band, and 23 of 30 bands stayed at one person: a band of one is asked to invite until somebody is in.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ members: 1, waiting: 0, songs: 0, song: 0 }));
vi.mock('@/lib/BandContext', async (orig) => {
  const band = () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Band', members: Array.from({ length: h.members }, (_, i) => ({ id: `m${i}` })) } });
  return { ...(await orig<typeof import('@/lib/BandContext')>()), useBand: band, useOptionalBand: band };
});
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<object>()), listBandInvitations: async () => ({ invites: Array.from({ length: h.waiting }, () => ({ status: 'waiting' })) }),
}));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: ({ turn }: { turn?: React.ReactNode }) => <div data-testid="desk">{turn}</div>,
}));
vi.mock('@/lib/supabase', async (orig) => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], count: h.songs, error: null }) : chain),
    apply: () => chain,
  });
  return { ...(await orig<object>()), supabase: chain };
});
import { HomeView } from '../HomeView';
import { takeInviteSheetRequest } from '@/app/components/notifications/InviteNoticeActions';
import { invitesChanged } from '@/lib/inviteEvents';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  Object.assign(h, { members: 1, waiting: 0, songs: 0 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const gig = (day = '2099-01-02') => ({ id: 'g0', title: 'Club Night', event_type: 'gig', status: 'confirmed', band_id: 'b1', event_date: day, start_time: '23:58' });
const NONE: never[] = [];
const MINE = { g0: [{ name: 'Me', userId: 'u1', status: 'pending' }] };
const SETTLED = {};
const home = async (events: unknown[], { asked = false } = {}) => {
  const go = { onQuickAction: vi.fn(), onCreateGig: vi.fn(), onAddDate: vi.fn(), onGoLive: vi.fn() };
  const view = (pageOpen = false) => (
    <HomeView
      selectedBand={{ id: 'b1', name: 'Band' } as never} expandedCard={null as never} setExpandedCard={() => {}} upcomingRehearsals={NONE} isHidden={false} pageOpen={pageOpen}
      dashboardData={{ upcomingEvents: events, recentQuotes: NONE } as never} isAdmin isSolo={false} currentUserId="u1" eventMembersMap={asked ? MINE : SETTLED} {...go}
    />
  );
  const { rerender } = render(view());
  await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  return { ...go, page: (open: boolean) => rerender(view(open)) };
};
const onHome = (id: string) => screen.queryAllByTestId(id).find((e) => !e.closest('[data-testid="desk"]')) ?? null;
const inviteStep = () => onHome('invite-step');

describe('a band of one, with a date', () => {
  it('Home still asks to invite, and doesn’t say all is done; Invite opens the sheet itself', async () => {
    const go = await home([gig()]);
    expect(screen.queryByTestId('get-started')).toBeNull();
    expect(screen.queryByText('You’re all caught up')).toBeNull();
    fireEvent.click(within(inviteStep()!).getByRole('button', { name: 'Invite' }));
    expect(go.onQuickAction).toHaveBeenCalledWith('Band Members');
    expect(takeInviteSheetRequest()).toBe(true);
    // The Duo's desk covers the page: it is there too.
    expect(within(screen.getByTestId('desk')).getByTestId('invite-step')).toBeInTheDocument();
  });

  it('an answer owed, and tonight’s gig, come before it', async () => {
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    await home([gig()], { asked: true });
    expect(before(onHome('your-turn')!, inviteStep()!)).toBe(true);
    expect(within(inviteStep()!).getByRole('button', { name: 'Invite' }).className).not.toMatch(/bg-accent/);
    cleanup();
    const d = new Date();
    await home([gig(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)]);
    expect(before(onHome('next-up')!, inviteStep()!)).toBe(true);
  });

  it('somebody is in, or the roster isn’t read: gone', async () => {
    h.members = 2;
    await home([gig()]);
    expect(inviteStep()).toBeNull();
    cleanup();
    h.members = 0;
    await home([gig()]);
    expect(inviteStep()).toBeNull();
  });

  it('Not now puts it away; it comes back once, a week later', async () => {
    const DAY = 86_400_000;
    const start = Date.now();
    const at = vi.spyOn(Date, 'now');
    const open = async (days: number) => {
      cleanup();
      at.mockReturnValue(start + days * DAY);
      await home([gig()]);
      return inviteStep();
    };
    fireEvent.click(within((await open(0))!).getByRole('button', { name: 'Not now' }));
    expect(inviteStep()).toBeNull();
    expect(onHome('your-turn')).not.toBeNull();
    expect(await open(6)).toBeNull();
    fireEvent.click(within((await open(8))!).getByRole('button', { name: 'Not now' }));
    expect(await open(40)).toBeNull();
    at.mockRestore();
  });
});

describe('what the first steps say', () => {
  it('an invite just sent is counted, with Home open and after the page over it goes', async () => {
    const go = await home([]);
    expect(onHome('get-started')!.textContent).not.toMatch(/invite sent/);
    h.waiting = 1;
    act(() => invitesChanged());
    await waitFor(() => expect(onHome('get-started')!.textContent).toMatch(/1 invite sent · waiting for them to join/));
    // Songs added in the Repertoire, a page over Home.
    go.page(true);
    h.songs = 3;
    go.page(false);
    await waitFor(() => expect(onHome('get-started')!.textContent).toMatch(/1 of 3/));
  });

  it('the first date is a gig or a rehearsal: the + menu has both', async () => {
    const go = await home([]);
    fireEvent.click(within(onHome('get-started')!).getByRole('button', { name: 'Add date: Add your first date' }));
    expect(go.onAddDate).toHaveBeenCalled();
    expect(go.onCreateGig).not.toHaveBeenCalled();
  });

  it('never five songs that aren’t there', async () => {
    await home([]);
    expect(screen.queryByText(/5 songs/)).toBeNull();
  });
});
