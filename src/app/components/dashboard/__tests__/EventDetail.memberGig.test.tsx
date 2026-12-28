import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// Review of 2.0, points 1 to 3: the gig's page for who plays it, days before and on its day.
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
  return { supabase: new Proxy({}, { get: () => () => builder() }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const { calc, band } = vi.hoisted(() => ({
  calc: vi.fn(),
  band: { id: 'band-1', name: 'Velvet Static', members: [{ role: 'admin', is_active: true, user_id: 'marta', profile: { id: 'marta', email: '', full_name: 'Marta C.', phone: '+1 917 555 0100' } }] },
}));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: calc }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [band] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: [
      { userId: 'me', name: 'Leo M.', role: 'Vocals', status: 'confirmed', fee: 300 },
      { userId: 'marta', name: 'Marta C.', role: 'Drums', status: 'confirmed' },
    ],
    loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null,
  }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { setTravelStart } from '@/lib/travel';

const gig = (over: Partial<EventData> = {}): EventData => ({
  id: 1, eventId: 'evt-1', eventType: 'gig', band_id: 'band-1', title: 'Harbor Lights', status: 'CONFIRMED', date: '2026-11-21',
  loadInTime: '15:00', soundcheckTime: '16:30', time: '20:30', endTime: '23:30',
  location: 'Harbor Lights Bar', venueName: 'Harbor Lights Bar', venueAddress: '12 Dock St', venueCity: 'Hoboken',
  price: '3000', members: [], color: '#000', currency: 'USD',
  setCount: 3, performanceMinutes: 135, dressCode: 'suits', mealIncluded: true, mealTime: '19:00', mealPlace: 'Barn kitchen',
  arrivalNotes: 'Side door, ring twice', guests: 80, notes: 'Bring a smile',
  ...over,
} as EventData);
const page = (over: Partial<EventData> = {}, props: Partial<React.ComponentProps<typeof EventDetail>> = {}) =>
  <EventDetail event={gig(over)} isAdmin={false} currentUserId="me" memberFee={300} userResponse="accepted" canRespond onDecline={vi.fn()} onClose={vi.fn()} {...props} />;
const at = (d: number, h: number, m = 0) => vi.setSystemTime(new Date(2026, 10, d, h, m));
const bar = () => screen.queryByTestId('ed-primary-bar');
const tiles = () => screen.getByTestId('gig-for-you');
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  setDeviceAccount('me');
  calc.mockReset();
  calc.mockResolvedValue({ distanceKm: 158, durationMinutes: 120, provider: 'google' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('days before', () => {
  beforeEach(() => at(16, 10));

  it('is what concerns them, with no large button, and Live among the options', async () => {
    render(page());
    await flush();
    const mine = within(tiles());
    expect(mine.getByTestId('tile-play').textContent).toBe('You play3 sets45 min each');
    expect(mine.getByTestId('tile-money').textContent).toContain('$300');
    expect(mine.getByTestId('tile-dress').textContent).toContain('Suits');
    expect(mine.getByTestId('tile-dress').tagName).toBe('DIV');
    expect(mine.getByTestId('tile-meal').textContent).toBe('Meal7 PMBarn kitchen');
    expect(bar()).toBeNull();
    // What no tile says stays on the page: the way in, how many people, the notes.
    const rest = screen.getByTestId('gig-for-band').textContent;
    expect(rest).toContain('Side door, ring twice');
    expect(rest).toContain('80');
    expect(rest).toContain('Bring a smile');
    expect(rest).not.toContain('Suits');
    // Live is the word of the gig's day: before it, it stays among the options.
    expect(screen.queryByRole('button', { name: 'Open Live' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    await screen.findByRole('dialog');
    expect(screen.getAllByText('Live', { selector: '[role="dialog"] *' }).length).toBeGreaterThan(0);
  });

  it('keeps the Setting row: indoors or out is read by who plays', async () => {
    render(page({ indoorOutdoor: 'OUTDOOR' } as unknown as Partial<EventData>));
    await flush();
    expect(screen.getByTestId('gig-for-band').textContent).toContain('SettingOUTDOOR');
  });

  it('says nothing nobody wrote', async () => {
    render(page({ setCount: undefined, performanceMinutes: undefined, dressCode: undefined, mealIncluded: undefined, mealTime: undefined, mealPlace: undefined, arrivalNotes: undefined, guests: undefined, notes: undefined }));
    await flush();
    for (const id of ['tile-play', 'tile-dress', 'tile-meal', 'gig-rehearsal', 'gig-changed']) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByTestId('gig-for-band')).toBeNull();
  });

  it('the time to leave, from where they start, with the time they like to spare', async () => {
    render(page());
    await flush();
    expect(screen.getByTestId('tile-travel').textContent).toContain('Add your start');
    act(() => setTravelStart({ label: '118 Kent Ave' }, 'me'));
    await waitFor(() => expect(screen.getByTestId('tile-travel').textContent).toContain('Leave 12:45 PM'));
    expect(screen.getByTestId('tile-travel').textContent).toContain('2 h by car');
    fireEvent.click(screen.getByTestId('tile-travel'));
    const sheet = within(await screen.findByRole('dialog'));
    expect(sheet.getByText('Only you see this')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: '30 min' }));
    expect(screen.getByTestId('tile-travel').textContent).toContain('Leave 12:30 PM');
    fireEvent.click(sheet.getByRole('button', { name: 'None' }));
    expect(screen.getByTestId('tile-travel').textContent).toContain('Leave 1 PM');
  });

  it('never makes a time up: no route, a failed one, no address', async () => {
    setTravelStart({ label: '118 Kent Ave' }, 'me');
    calc.mockResolvedValue({ distanceKm: 158, durationMinutes: null, provider: 'straight' });
    const { unmount } = render(page());
    await waitFor(() => expect(screen.getByTestId('tile-travel').textContent).toMatch(/About .* away/));
    expect(tiles().textContent).not.toContain('Leave');
    unmount();
    render(page({ location: 'TBD', venueName: undefined, venueAddress: undefined, venueCity: undefined }));
    await flush();
    expect(screen.queryByTestId('tile-travel')).toBeNull();
  });

  it('a time that changed is said until it is closed', async () => {
    const { rerender } = render(page({ loadInTime: '16:00' }));
    await flush();
    expect(screen.queryByTestId('gig-changed')).toBeNull();
    rerender(page());
    const card = await screen.findByTestId('gig-changed');
    expect(card.textContent).toContain('Load-in 3 PM');
    expect(card.textContent).toContain('Changed from 4 PM');
    fireEvent.click(within(card).getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('gig-changed')).toBeNull();
  });

  it('the band in one list, my answer with the way to take it back', async () => {
    render(page());
    await flush();
    const list = within(screen.getByTestId('gig-band-list'));
    expect(list.getByTestId('row-lineup').textContent).toContain('2 of 2 going');
    fireEvent.click(list.getByTestId('row-answer'));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('is not the page of an admin, nor of who has not said yes', async () => {
    const { unmount } = render(page({}, { isAdmin: true }));
    await flush();
    expect(screen.queryByTestId('gig-for-you')).toBeNull();
    unmount();
    render(page({}, { userResponse: 'pending' }));
    await flush();
    expect(screen.queryByTestId('gig-for-you')).toBeNull();
  });
});

describe('on its day', () => {
  beforeEach(() => setTravelStart({ label: '118 Kent Ave' }, 'me'));

  it('morning: when to leave, the way there, how to get in and who to call', async () => {
    at(21, 12, 30);
    render(page());
    await waitFor(() => expect(screen.getByTestId('leave-how').textContent).toContain('2 h by car, without traffic'));
    expect(screen.getByText(/^Leave by$/i)).toBeTruthy();
    expect(within(bar()!).getByRole('button').textContent).toContain('Directions');
    // Once on the page: the card has none while it is the large button.
    expect(screen.getAllByText('Directions')).toHaveLength(1);
    const way = within(screen.getByTestId('gig-getting-in'));
    expect(way.getByText('Side door, ring twice')).toBeTruthy();
    expect(way.getByRole('link', { name: 'Call Marta C.' }).getAttribute('href')).toBe('tel:+19175550100');
    expect(within(screen.getByTestId('gig-band-list')).getByTestId('row-fee').textContent).toContain('$300');
  });

  it('past the time to leave the load-in is the large one again', async () => {
    at(21, 13);
    render(page());
    await flush();
    await flush();
    expect(screen.queryByTestId('leave-how')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: /Load-in/i })).toBeTruthy();
  });

  it('at the venue no button, then Live from half an hour before the soundcheck', async () => {
    at(21, 15, 30);
    const { unmount } = render(page());
    await flush();
    expect(bar()).toBeNull();
    // Late is late: the way in is still said.
    expect(screen.getByTestId('gig-getting-in').textContent).toContain('Side door, ring twice');
    unmount();
    at(21, 16);
    render(page());
    await flush();
    expect(bar()!.textContent).toContain('Live');
  });

  // The leader can start Live at any time of the day: an early soundcheck, a run-through, an encore.
  it.each([
    ['in the morning', 12, 30],
    ['at the venue, before the soundcheck', 15, 30],
    ['after the written end', 23, 45],
  ])('has a way into Live %s', async (_when, h, m) => {
    at(21, h, m);
    render(page());
    await flush();
    expect(screen.getAllByRole('button', { name: 'Open Live' })).toHaveLength(1);
  });

  it('the next night, a gig that is over offers nothing to open, as for an admin', async () => {
    at(22, 20);
    render(page());
    await flush();
    expect(screen.queryByRole('button', { name: 'Open Live' })).toBeNull();
  });
});
