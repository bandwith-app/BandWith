/**
 * 2.0, asked by the owners: from the first screen of a gig its details are seen and opened (setlist,
 * lineup, rider & stage, money), each with a fact that is true.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';

const band = { id: 'band-1', name: 'Test Band', logoGlyphIndex: 1, accent: 'lime' };
const songs = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    // The gig linked to its new setlist: the gig's row comes back (case 250).
    let linking = false;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'update') return () => ((linking = true), b);
        if (prop === 'then') {
          const data = linking ? [{ id: 'gig' }] : setlistId ? songs.list : null;
          const p = Promise.resolve({ data, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
const leader = vi.hoisted(() => ({ on: [] as unknown[], now: { here: false, name: null as string | null } }));
vi.mock('@/app/components/event/useLeaderHere', () => ({ useLeaderHere: (id: unknown, on: boolean) => (leader.on.push(on && id), leader.now) }));
const layout = vi.hoisted(() => ({ rail: false, wide: false }));
vi.mock('@/lib/deviceRegions', async (orig) => ({ ...(await orig<object>()), useRailLayout: () => layout }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: band, bands: [band] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
const members = vi.hoisted(() => [
  { userId: 'u-1', name: 'Maya Brooks', initials: 'MB', role: 'Guitar', fee: 450, status: 'confirmed', paidAt: null },
  { userId: 'u-2', name: 'Sam Ortiz', initials: 'SO', role: 'Bass', fee: 300, status: 'pending', paidAt: null },
]);
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members, loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import { useRailHost, useRailSnapshot } from '@/lib/railActions';
import type { EventData } from '../EventCard';

const gig = { id: 1, eventId: 'evt-1', eventType: 'gig', band_id: 'band-1', title: 'Harbor Lights', status: 'CONFIRMED', date: '2099-12-12', time: '21:00', location: 'Harbor Lights Bar, Hoboken', price: '3000', members: [], color: '#000', setlistId: 'sl-1' } as unknown as EventData;
const song = (n: number, seconds: number | null) => ({ id: `r${n}`, song_id: `s${n}`, set_number: 1, position: n, song: { title: `Song ${n}`, artist: '', duration_seconds: seconds } });
const page = (over: Partial<React.ComponentProps<typeof EventDetail>> = {}) => render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig} {...over} />);
/** The songs are on the black display, over the tiles. */
const setlistTile = () => screen.getByTestId('tile-setlist');
const tiles = () => within(screen.getByRole('navigation', { name: 'Details' }));
const tile = (name: RegExp) => tiles().getByRole('button', { name });

beforeEach(() => {
  songs.list = [song(1, 240), song(2, 210), song(3, null)];
});
afterEach(cleanup);

describe("a gig's details on its first screen", () => {
  it('the setlist: songs, the lengths that are known, and how many are not; one tap opens it', async () => {
    page();
    await waitFor(() => expect(setlistTile().textContent).toContain('3 songs'));
    expect(setlistTile().textContent).toContain('8 min · 1 with no length');
    fireEvent.click(setlistTile());
    expect(await screen.findByRole('dialog', { name: /Setlist/ })).toBeTruthy();
  });

  it('every length known: just the total', async () => {
    songs.list = [song(1, 240), song(2, 210)];
    page();
    await waitFor(() => expect(setlistTile().textContent).toContain('8 min'));
    expect(setlistTile().textContent).not.toContain('no length');
  });

  it('the lineup: who is still to answer; an admin has the money', async () => {
    page();
    await waitFor(() => expect(tile(/^Lineup/).textContent).toMatch(/1/));
    expect(tile(/^Money/)).toBeTruthy();
  });

  it('a member: their own fee, never the band’s money', async () => {
    page({ isAdmin: false, currentUserId: 'u-2', userResponse: 'accepted' });
    await waitFor(() => expect(tile(/^Your fee/).textContent).toContain('300'));
    expect(tiles().queryByRole('button', { name: /^Money/ })).toBeNull();
    expect(screen.queryByText(/3,000|450/)).toBeNull();
  });
});

// 2.0: with nothing in the setlist, "in sync with the leader" promised words that weren't there.
describe('Open Live says who follows whom, on the day', () => {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sub = () => {
    const live = within(screen.getByTestId('ed-primary-bar')).getByRole('button', { name: 'Open Live' });
    return document.getElementById(live.getAttribute('aria-describedby')!)?.textContent;
  };
  it.each([
    [true, 'The band follows your screen'],
    [false, 'Waiting for the leader'],
  ])('with songs, nobody in Live (admin: %s)', async (isAdmin, words) => {
    page({ isAdmin, event: { ...gig, date: today, time: '23:59' } as EventData });
    await waitFor(() => expect(sub()).toBe(words));
    expect(leader.on[leader.on.length - 1]).toBeTruthy();
  });
  // R1 (the walk of Dec 28): "In sync with the leader" with nobody leading, before and after the gig.
  it('in sync only with somebody who leads', async () => {
    leader.now = { here: true, name: 'Leo' };
    try {
      page({ isAdmin: false, event: { ...gig, date: today, time: '23:59' } as EventData });
      await waitFor(() => expect(sub()).toBe('In sync with Leo'));
    } finally {
      leader.now = { here: false, name: null };
    }
  });
  it('another day: nobody is listened for', async () => {
    leader.on.length = 0;
    page({ isAdmin: false });
    await waitFor(() => expect(tile(/^Your fee/)).toBeTruthy());
    expect(leader.on.every((on) => !on)).toBe(true);
  });
  it.each([
    [true, "Offline · the band can't follow you"],
    [false, "Offline · you can't follow the leader"],
  ])('the signal goes: the line stops promising it, and it is back with the signal (admin: %s)', async (isAdmin, words) => {
    page({ isAdmin, event: { ...gig, date: today, time: '23:59' } as EventData });
    await waitFor(() => expect(sub()).toBeTruthy());
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      act(() => void window.dispatchEvent(new Event('offline')));
      await waitFor(() => expect(sub()).toBe(words));
      online.mockReturnValue(true);
      act(() => void window.dispatchEvent(new Event('online')));
      await waitFor(() => expect(sub()).not.toMatch(/Offline/));
    } finally {
      online.mockRestore();
    }
  });
  it('on the iPhone Duo too: the button with words, not a play sign in the rail alone', async () => {
    layout.rail = true;
    const Rail = () => (useRailHost(), null);
    const rail = renderHook(() => useRailSnapshot());
    try {
      render(<Rail />);
      page({ event: { ...gig, date: today, time: '23:59' } as EventData });
      await waitFor(() => expect(sub()).toBe('The band follows your screen'));
      await act(async () => {});
      expect(rail.result.current.actions.map((a) => a.label)).not.toContain('Open Live');
    } finally {
      layout.rail = false;
    }
  });
  it('with none: who can pick them has that to do first, as in a rehearsal; Live stays at the top', async () => {
    songs.list = [];
    page({ event: { ...gig, date: today, time: '23:59' } as EventData });
    await waitFor(() => expect(within(screen.getByTestId('ed-primary-bar')).getByRole('button', { name: 'Pick songs' })).toBeTruthy());
    expect(screen.getAllByRole('button', { name: 'Open Live' })).toHaveLength(1);
  });
  it('with none, a member: Open Live, and No songs yet', async () => {
    songs.list = [];
    page({ isAdmin: false, event: { ...gig, date: today, time: '23:59' } as EventData });
    await waitFor(() => expect(sub()).toBe('No songs yet'));
  });
});

// 2.0: a canceled gig asks and promises nothing: no answer kept lit, no "going".
it('a canceled gig: who had confirmed, and no "You’re in"', async () => {
  page({ event: { ...gig, status: 'DRAFT', cancelled: true } as EventData, userResponse: 'accepted', canRespond: true });
  await waitFor(() => expect(tile(/^Lineup/).textContent).toContain('1 of 2 confirmed'));
  expect(screen.queryByTestId('ed-gig-answered')).toBeNull();
  expect(screen.queryByText("You're in")).toBeNull();
});

// 2.0 (owner, Dec 25): black is for music, so my answer is a fact beside the hours, with Change.
describe('a rehearsal, answered', () => {
  const rehearsal = { ...gig, eventType: 'rehearsal', status: 'REHEARSAL', title: 'Weekly rehearsal', endTime: '23:00' } as unknown as EventData;
  const onRespond = vi.fn(async () => {});
  const props = { isAdmin: false, currentUserId: 'u-2', canRespond: true, onRespond, event: rehearsal } as Partial<React.ComponentProps<typeof EventDetail>>;
  it('"You\'re in" in the head, no card; Change shows the two answers and goes away once one is saved', async () => {
    page({ ...props, userResponse: 'accepted' });
    expect(screen.getByTestId('rsvp-answer').textContent).toBe("You're in");
    expect(screen.queryByRole('radiogroup', { name: 'Your RSVP' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Your RSVP' })).getByRole('radio', { name: "I can't" }));
    await waitFor(() => expect(screen.queryByRole('radiogroup', { name: 'Your RSVP' })).toBeNull());
    expect(onRespond).toHaveBeenCalled();
  });
  it('still to answer: the answer is the bar at the bottom, nothing said in the head', () => {
    page({ ...props, userResponse: 'pending' });
    expect(screen.queryByTestId('rsvp-answer')).toBeNull();
    expect(screen.getByRole('radiogroup', { name: 'Your RSVP' })).toBeTruthy();
  });
});

// The owner chose this page: tablets and computers have it too, and their button says the phone's words.
describe('a gig on a tablet or a computer', () => {
  beforeEach(() => {
    layout.wide = true;
  });
  afterEach(() => {
    layout.wide = false;
  });
  it('starts with the day and the one display', async () => {
    page();
    await waitFor(() => expect(document.querySelector('[data-strong]')).toBeTruthy());
    expect(await screen.findByTestId('tile-setlist')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'OVERVIEW' })).toBeTruthy();
  });
  it('its button: "See what’s open" and what it is; from another tab it goes to the list', async () => {
    page();
    fireEvent.click(await screen.findByRole('tab', { name: 'SETLIST' }));
    expect(screen.queryByRole('region', { name: 'Show readiness' })).toBeNull();
    const button = await within(await screen.findByTestId('ed-primary-bar')).findByRole('button', { name: /^See list: See what’s open$/ });
    expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toMatch(/^\d+ to do: .*rider/);
    fireEvent.click(button);
    const list = await screen.findByRole('region', { name: 'Show readiness' });
    await waitFor(() => expect(list.contains(document.activeElement)).toBe(true));
  });
});
