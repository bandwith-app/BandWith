// The first sub to say yes gets the gig: a band's request is on their own Home, not one page away
// under Sub gigs. With nothing to answer, a gig as a sub is a date like any other.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DeputyGig } from '@/lib/services/deputies';

const h = vi.hoisted(() => ({ admin: false }));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: h.admin, selectedBand: { id: 'b1', name: 'Band' } }),
  useOptionalBand: () => ({ isAdmin: h.admin, selectedBand: { id: 'b1', name: 'Band' } }),
}));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: ({ turn, nextGig, onOpenGig }: { turn?: React.ReactNode; nextGig?: { title: string; lineup?: string[] } | null; onOpenGig?: () => void }) => (
    <div data-testid="desk"><button onClick={onOpenGig}>desk {nextGig?.title ?? 'none'}</button><i data-testid="desk-lineup">{nextGig?.lineup?.join()}</i>{turn}</div>
  ),
}));
// A band with nothing in it: no songs, read already.
vi.mock('@/app/components/home/GetStarted', async (orig) => ({
  ...(await orig<typeof import('@/app/components/home/GetStarted')>()),
  useBandSongCount: (_id: unknown, on: boolean) => (on ? 0 : null),
  useWaitingInvites: () => 0,
}));
import { HomeView } from '../HomeView';
import { subAsks, subEvents } from '@/lib/subHome';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
beforeEach(() => { h.admin = false; });
afterEach(cleanup);

const sub = (over: Partial<DeputyGig>): DeputyGig => ({
  id: 'q1', token: 't', status: 'pending', deputy_name: 'Leo M.', role: 'Vocals', fee: 150, currency: 'USD', reply_note: null, responded_at: null,
  band_name: 'The Late Shift', event_title: 'Jazz Brunch', event_type: 'gig', event_date: '2099-01-09', start_time: '12:00:00', end_time: '15:00:00',
  load_in_time: null, soundcheck_time: null, venue_name: 'Harbor House Hotel', venue_city: 'Jersey City', venue_address: null,
  event_cancelled: false, changes: [], before: {}, closed: false, ...over,
});
const invite = { id: 'g0', title: 'Club Night', event_type: 'gig', status: 'confirmed', band_id: 'b1', event_date: '2099-01-02', start_time: '21:00' };

const MEMBERS = { g0: [{ name: 'Me', userId: 'u1', status: 'pending' }] };

// The same list each time, as the app hands it.
const NO_REHEARSALS: never[] = [];
const home = (subGigs: DeputyGig[], { solo = true, events = [] as unknown[], day = undefined as never } = {}) => {
  const go = { onOpenSub: vi.fn(), onSelectEvent: vi.fn(), onGoLive: vi.fn() };
  const recentQuotes: unknown[] = [];
  const view = (gigs: DeputyGig[]) => (
    <HomeView
      selectedBand={{ id: solo ? 'solo' : 'b1', name: 'Band' } as never} expandedCard={null as never} setExpandedCard={() => {}} upcomingRehearsals={NO_REHEARSALS} currentRehearsal={null}
      onRehearsalClick={() => {}} isHidden={false} dashboardData={{ upcomingEvents: events, recentQuotes } as never} isAdmin={h.admin} isSolo={solo} currentUserId="u1"
      eventMembersMap={MEMBERS} subGigs={gigs} day={day} {...go}
    />
  );
  const { rerender } = render(view(subGigs));
  return { ...go, now: (gigs: DeputyGig[]) => rerender(view(gigs)) };
};
/** Home itself: the desk's stand-in draws the same list once more. */
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-turn]')].filter((r) => !r.closest('[data-testid="desk"]'));

describe('a request as a sub on their own Home', () => {
  it.each([['with no band', true], ['in a band of their own, before its questions', false]])('%s: first in Your turn, with the band, the day and the way to answer', (_w, solo) => {
    const go = home([sub({})], { solo, events: solo ? [] : [invite] });
    const [first] = rows();
    expect(first.dataset.turn).toBe('sub');
    for (const said of [/The Late Shift/, /Jazz Brunch/, /Harbor House Hotel/]) expect(first.textContent).toMatch(said);
    expect(first.textContent).toMatch(/Fri\s*Jan/i);
    fireEvent.click(within(first).getByRole('button', { name: /^Answer: Jazz Brunch/ }));
    expect(go.onOpenSub).toHaveBeenCalledWith('q1');
    expect(go.onSelectEvent).not.toHaveBeenCalled();
  });

  it('a change since their yes is asked too, after what has no answer yet', () => {
    home([sub({ id: 'q2', status: 'available', changes: ['start'], event_title: 'Summer Wedding', event_date: '2099-01-04' }), sub({})]);
    expect(rows().map((r) => r.dataset.turn)).toEqual(['sub', 'sub']);
    expect(rows()[0].textContent).toMatch(/Jazz Brunch/);
    expect(rows()[1].textContent).toMatch(/Something changed.*The Late Shift.*Summer Wedding/);
  });

  it('answered, withdrawn, covered or over: nothing is asked and nothing is ahead', () => {
    home([sub({ status: 'unavailable' }), sub({ id: 'q3', status: 'cancelled', covered: true, closed: true }), sub({ id: 'q4', status: 'available', event_cancelled: true }), sub({ id: 'q5', closed: true })]);
    expect(rows()).toEqual([]);
    expect(screen.queryByText('Jazz Brunch')).toBeNull();
  });
});

describe('a gig ahead as a sub', () => {
  const yes = sub({ status: 'available' });
  it.each([['with no band', true, false], ['an admin of their own band', false, true]])('%s: it is Next up under its band, and opens Sub gigs on it, never the band page’s tools', (_w, solo, admin) => {
    h.admin = admin;
    const go = home([yes], { solo, events: [] });
    const card = screen.getAllByText('Jazz Brunch').find((e) => !e.closest('[data-testid="desk"]'))!;
    expect(card).toBeInTheDocument();
    expect(screen.getAllByText('The Late Shift').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /^Open/ }));
    expect(go.onOpenSub).toHaveBeenCalledWith('q1');
    expect(go.onSelectEvent).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Live/ })).toBeNull();
    expect(screen.getByTestId('desk-lineup').textContent).toBe('The Late Shift');
    fireEvent.click(screen.getByRole('button', { name: 'desk Jazz Brunch' }));
    expect(go.onOpenSub).toHaveBeenCalledTimes(2);
  });

  it('later than the band’s own gig, it comes after it', () => {
    const go = home([yes], { solo: false, events: [invite] });
    expect(screen.getByRole('button', { name: 'desk Club Night' })).toBeInTheDocument();
    const later = screen.getAllByText('Jazz Brunch').find((e) => !e.closest('[data-testid="desk"]'))!;
    expect((later.closest('li') ?? later.parentElement!).textContent).toMatch(/The Late Shift/);
    fireEvent.click(later);
    expect(go.onOpenSub).toHaveBeenCalledWith('q1');
  });
});

describe('after the answer', () => {
  // 12-26: the request went and the gig didn't come, until Home was opened again.
  it('Home is still open: the request leaves and the gig is Next up', () => {
    const { now } = home([sub({})]);
    expect(rows()).toHaveLength(1);
    expect(screen.queryByTestId('next-up')).toBeNull();
    now([sub({ status: 'available' })]);
    expect(rows()).toEqual([]);
    expect(screen.getByTestId('next-up').textContent).toMatch(/The Late Shift.*Jazz Brunch/);
  });

  it('nothing is asked any more: a yes is a gig ahead, a maybe is neither', () => {
    expect(subAsks([sub({})])).toHaveLength(1);
    expect(subEvents([sub({})])).toEqual([]);
    const said = sub({ status: 'available' });
    expect(subAsks([said])).toEqual([]);
    expect(subEvents([said])[0]).toMatchObject({ title: 'Jazz Brunch', event_date: '2099-01-09', sub: { requestId: 'q1', band: { name: 'The Late Shift' } } });
    // Not sure yet: nothing more to ask, and nothing booked.
    expect([subAsks([sub({ status: 'maybe' })]), subEvents([sub({ status: 'maybe' })])]).toEqual([[], []]);
  });
});

describe('the wide Home of a new band', () => {
  const wide = (gigs: DeputyGig[]) => {
    h.admin = true;
    const host = document.body.appendChild(document.createElement('div'));
    home(gigs, { solo: false, day: { host, changes: { list: () => [], unread: false, onOpen: vi.fn(), onRetry: vi.fn() }, lineups: () => 'read', nameOf: (m: { name: string }) => m.name, onRetryLineups: vi.fn(), onPersonalGig: vi.fn(), inView: true } as never });
    return within(within(host).getByTestId('home-day'));
  };

  it('a gig ahead as a sub comes after the first step, never in its place', () => {
    const day = wide([sub({ status: 'available' })]);
    const step = day.getByTestId('day-first-step');
    expect(step.textContent).toContain('Add your songs');
    expect(step.compareDocumentPosition(day.getByTestId('next-up')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // One lime button: the list on the left doesn't have a second one for the same step.
    expect(document.querySelectorAll('button.bg-accent')).toHaveLength(1);
  });

  it('while a band waits for their yes, the step is there and its button is not the main one', () => {
    const day = wide([sub({})]);
    expect(within(day.getByTestId('day-first-step')).getByRole('button').className).not.toMatch(/bg-accent/);
  });
});
