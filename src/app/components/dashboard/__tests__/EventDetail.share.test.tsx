/**
 * "Share this gig" in a gig's Options: a band's confirmed gig still to come.
 * Admins always; members only once an admin made the gig public.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: null, error: null });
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
const share = vi.hoisted(() => ({
  read: vi.fn(),
  render: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));
vi.mock('@/lib/publicGig', async (orig) => ({ ...(await orig<typeof import('@/lib/publicGig')>()), readPublicGig: share.read }));
vi.mock('@/lib/shareCardRender', () => ({ renderShareCard: share.render, paintShareCard: vi.fn(async () => true), shareCardFileName: () => 'card.png' }));
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useCalendarToken: () => ({ token: null, loading: false }),
  useEventCalendarToken: () => ({ token: null, loading: false }),
  useCalendarLinkReview: () => false,
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [{ id: 'band-1', name: 'Velvet Static' }] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: vi.fn() }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const EVT = '11111111-2222-4333-8444-555555555555';
const CODE = '0123456789abcdef';
const gig: EventData = {
  id: 1,
  eventId: EVT,
  band_id: 'band-1',
  band_name: 'Velvet Static',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  eventType: 'gig',
  date: '2099-12-12',
  time: '21:00',
  location: 'Aurora Rooftop',
  venueName: 'Aurora Rooftop',
  venueCity: 'Brooklyn',
  venueAddress: '212 Water St',
  price: '1800',
  notes: 'Parking in the back',
  clientName: 'Aurora Events',
  members: [],
  color: '#000',
};
const link = (isPublic: boolean) => ({ state: 'ready', link: { eventId: EVT, code: CODE, isPublic, title: null, showVenue: true } });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const show = (event: EventData, extra: Record<string, unknown> = {}) =>
  render(<EventDetail event={event} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-2" userResponse="accepted" {...extra} />);
const options = async () => {
  fireEvent.click((await screen.findAllByRole('button', { name: 'Options' }))[0]);
  return screen.findByRole('dialog', { name: /Options/ });
};

describe('Event detail: share this gig', () => {
  it('an admin opens Share from Options and gets the card of the gig, with nothing private on it', async () => {
    share.read.mockResolvedValue({ state: 'ready', link: null });
    show(gig, { isAdmin: true });
    fireEvent.click(within(await options()).getByRole('button', { name: 'Share this gig' }));
    const sheet = await screen.findByRole('dialog', { name: /Share this gig/ });
    await waitFor(() => expect(share.render).toHaveBeenCalled());
    const card = (share.render.mock.calls[share.render.mock.calls.length - 1] as unknown[])[1];
    expect(card).toMatchObject({ band: 'Velvet Static', title: 'Rooftop Session', venue: 'Aurora Rooftop', city: 'Brooklyn', month: 'DEC', day: '12' });
    const text = JSON.stringify(card);
    for (const secret of ['1800', 'Parking', 'Aurora Events', '212 Water']) expect(text).not.toContain(secret);
    expect(within(sheet).getByRole('switch', { name: 'Public gig' })).toBeTruthy();
    // An admin's link is read when Share opens, not on every gig they open.
    expect(share.read).toHaveBeenCalledTimes(1);
  });

  it('an admin who only opens the gig reads no link', async () => {
    share.read.mockResolvedValue({ state: 'ready', link: null });
    show(gig, { isAdmin: true });
    await options();
    expect(share.read).not.toHaveBeenCalled();
  });

  it('a member has no Share until an admin made the gig public', async () => {
    share.read.mockResolvedValue(link(false));
    show(gig, { isAdmin: false });
    const sheet = await options();
    await waitFor(() => expect(share.read).toHaveBeenCalledWith(EVT));
    expect(within(sheet).queryByRole('button', { name: 'Share this gig' })).toBeNull();
  });

  it('a member shares a public gig, without the controls of an admin', async () => {
    share.read.mockResolvedValue(link(true));
    show(gig, { isAdmin: false });
    await waitFor(() => expect(share.read).toHaveBeenCalled());
    fireEvent.click(await within(await options()).findByRole('button', { name: 'Share this gig' }));
    const sheet = await screen.findByRole('dialog', { name: /Share this gig/ });
    expect(within(sheet).queryByRole('switch')).toBeNull();
    expect(within(sheet).getByTestId('public-gig-link').textContent).toBe(`bandwith.fun/g/${CODE}`);
  });

  it.each([
    ['a rehearsal', { status: 'REHEARSAL', eventType: 'rehearsal' }],
    ['a quote', { status: 'QUOTE' }],
    ['a past gig', { date: '2020-01-10' }],
    ['a personal gig', { band_id: undefined }],
  ])('never on %s, not even for an admin', async (_name, change) => {
    show({ ...gig, ...change } as EventData, { isAdmin: true });
    await screen.findAllByText(gig.title);
    // Some of these have no Options at all; where there is one, Share is not in it.
    const more = screen.queryAllByRole('button', { name: 'Options' })[0];
    if (more) {
      fireEvent.click(more);
      await screen.findByRole('dialog', { name: /Options/ });
    }
    expect(screen.queryByRole('button', { name: 'Share this gig' })).toBeNull();
    expect(share.read).not.toHaveBeenCalled();
  });
});
