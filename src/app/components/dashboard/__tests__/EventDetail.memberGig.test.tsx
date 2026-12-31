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
// The gig's setlist, where a test needs the black card.
const { setlist } = vi.hoisted(() => ({ setlist: { rows: null as unknown[] | null } }));
vi.mock('@/lib/livePackStore', async (orig) => {
  const real = await orig<typeof import('@/lib/livePackStore')>();
  return { ...real, fetchSetlistRows: async (id: string) => (setlist.rows ? { rows: setlist.rows as never, error: null } : real.fetchSetlistRows(id)) };
});
const layout = vi.hoisted(() => ({ rail: false, wide: false }));
vi.mock('@/lib/deviceRegions', async (orig) => ({ ...(await orig<object>()), useRailLayout: () => layout }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: calc }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [band] }), useOptionalBand: () => null }));
// The real one says "Past event" of any day gone by.
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => <span data-testid="weather" /> }));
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
  setlist.rows = null;
  layout.wide = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  setDeviceAccount('me');
  calc.mockReset();
  calc.mockResolvedValue({ distanceKm: 158, durationMinutes: 120, provider: 'google' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// An admin who is in the lineup travels too: their own way there, on their own page of the gig.
describe('an admin who plays it', () => {
  const admin = (over: Partial<EventData> = {}, props: Partial<React.ComponentProps<typeof EventDetail>> = {}) => page(over, { isAdmin: true, ...props });

  it('sets their start as a member does, and reads when to leave under the tiles, which stay', async () => {
    at(16, 10);
    render(admin());
    await flush();
    expect(screen.queryByTestId('gig-for-you')).toBeNull();
    expect(screen.getByTestId('tile-travel').textContent).toContain('Add your start');
    // The management tiles are the same ones: this one is beside them, not among them.
    expect(screen.getByTestId('detail-tiles').contains(screen.getByTestId('tile-travel'))).toBe(false);
    expect(screen.getByTestId('tile-money').textContent).toContain('Money');
    act(() => setTravelStart({ label: '118 Kent Ave' }, 'me'));
    await waitFor(() => expect(screen.getByTestId('tile-travel').textContent).toContain('Leave 12:45 PM'));
    expect(screen.getByTestId('tile-travel').textContent).toContain('2 h by car');
    fireEvent.click(screen.getByTestId('tile-travel'));
    expect(within(await screen.findByRole('dialog')).getByText('Only you see this')).toBeTruthy();
  });

  it('on the day: when to leave is on the day card', async () => {
    at(21, 9);
    setTravelStart({ label: '118 Kent Ave' }, 'me');
    render(admin());
    await waitFor(() => expect(document.body.textContent).toMatch(/Leave by 12:45 PM|Leave around 12:45 PM|12:45/));
    expect(document.body.textContent).toContain('2 h by car, without traffic');
    expect(screen.queryByTestId('tile-travel')).toBeNull();
  });

  it('none for an admin who is not in the lineup, has not said yes, or said no', async () => {
    at(16, 10);
    setTravelStart({ label: '118 Kent Ave' }, 'me');
    for (const props of [{ canRespond: false }, { canRespond: undefined }, { userResponse: 'pending' as const }, { userResponse: 'declined' as const }]) {
      const { unmount } = render(admin({}, props));
      await flush();
      expect(screen.queryByTestId('tile-travel')).toBeNull();
      unmount();
    }
    expect(calc).not.toHaveBeenCalled();
  });
});

describe('days before', () => {
  beforeEach(() => at(16, 10));

  it('is what concerns them, with no large button, and Live among the options', async () => {
    render(page());
    await flush();
    const mine = within(tiles());
    expect(mine.getByTestId('tile-play').textContent).toBe('On stage3 sets45 min each');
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

  // Walk 7, F3.
  it('what is for the band that changed is said too', async () => {
    const { rerender } = render(page({ dressCode: 'All black' }));
    await flush();
    rerender(page({ dressCode: 'suits', setCount: 2 }));
    const card = await screen.findByTestId('gig-changed');
    expect(card.textContent).toContain('Dress code · Suits');
    expect(card.textContent).toContain('Changed from All black');
    expect(card.textContent).toContain('Sets · 2 sets');
    expect(card.textContent).toContain('Changed from 3 sets · 45 min each');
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

  // Walk 7, F4: the heading goes with its tiles (a gear tile comes by itself, so the page says it by what follows).
  it('no "Tonight" with nothing under it', async () => {
    at(21, 12, 30);
    const head = () => within(tiles()).getByRole('heading', { name: 'Tonight' }).parentElement!;
    const hiddenWhenBare = '[&:has(+nav:empty)]:hidden';
    const { unmount } = render(page({ setCount: undefined, performanceMinutes: undefined, dressCode: undefined, mealIncluded: undefined, mealTime: undefined, mealPlace: undefined }));
    await flush();
    expect(head().classList.contains(hiddenWhenBare)).toBe(true);
    expect(head().matches(':has(+nav:empty)')).toBe(true);
    unmount();
    render(page());
    await flush();
    expect(head().matches(':has(+nav:empty)')).toBe(false);
  });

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

  it('a time to leave that has just gone by says to leave now, until the load-in', async () => {
    at(21, 13);
    render(page());
    await waitFor(() => expect(screen.getByTestId('leave-how')).toBeTruthy());
    expect(within(screen.getByTestId('gig-day-card')).getByRole('heading', { level: 2 }).textContent).toBe('Leave now, LOAD-IN 3\u00a0PM');
    fireEvent.click(screen.getByTestId('leave-how'));
    const sheet = within(await screen.findByRole('dialog'));
    expect(sheet.getByText('Leave now')).toBeTruthy();
    expect(sheet.queryByText('Leave by')).toBeNull();
  });

  it('from the load-in nobody is told to leave', async () => {
    at(21, 15);
    render(page());
    await flush();
    await flush();
    expect(screen.queryByText('Leave now')).toBeNull();
    expect(screen.queryByTestId('leave-how')).toBeNull();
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

describe('a show that runs late locks nobody out', () => {
  const live = () => screen.queryAllByRole('button', { name: 'Open Live' });
  const who: [string, Partial<React.ComponentProps<typeof EventDetail>>][] = [['who plays it', {}], ['an admin', { isAdmin: true }]];

  it.each(who)('%s has Live until three hours after the written end, and the page does not call it past', async (_w, props) => {
    at(22, 0, 30);
    render(page({}, props));
    await flush();
    expect(live()).toHaveLength(1);
    expect(screen.queryByText('PAST GIG')).toBeNull();
    expect(screen.queryByText('COMPLETED')).toBeNull();
    expect(screen.queryByTestId('weather')).toBeNull();
  });

  it.each(who)('%s: after that the gig is past', async (_w, props) => {
    at(22, 2, 30);
    render(page({}, props));
    await flush();
    expect(live()).toHaveLength(0);
    expect(screen.getByText('PAST GIG')).toBeTruthy();
  });

  it('after midnight, with the show still on, the header does not say the day is past', async () => {
    at(22, 0, 30);
    render(page({ time: '22:00', endTime: '01:00' }));
    await flush();
    expect(screen.queryByTestId('weather')).toBeNull();
  });

  it('the same for a rehearsal that runs over', async () => {
    at(22, 0, 30);
    render(page({ eventType: 'rehearsal', status: 'REHEARSAL', time: '21:00', endTime: '23:30', loadInTime: undefined, soundcheckTime: undefined }));
    await flush();
    // A rehearsal's button says Rehearse.
    expect(screen.queryAllByRole('button', { name: 'Rehearse' })).toHaveLength(1);
    expect(screen.queryByText('PAST REHEARSAL')).toBeNull();
  });

  it('355: the night of a rehearsal I can\'t make has no Rehearse and no time to leave, the one I can has both', async () => {
    setTravelStart({ label: '118 Kent Ave' }, 'me');
    at(21, 20, 45);
    const on = { eventType: 'rehearsal', status: 'REHEARSAL', time: '21:00', endTime: '23:30', loadInTime: undefined, soundcheckTime: undefined, is_recurring: true, recurrence_rule: { frequency: 'weekly' } } as Partial<EventData>;
    const { rerender } = render(page({ ...on, title: 'Basement Jam' }));
    await flush();
    expect(screen.queryAllByRole('button', { name: 'Rehearse' }).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('leave-line')).not.toBeNull();
    rerender(page({ ...on, title: 'Basement Jam' }, { nightOut: true, lineupNights: [{ userId: 'me', cantNights: ['2026-11-21'] }] }));
    await flush();
    expect(screen.queryAllByRole('button', { name: 'Rehearse' })).toHaveLength(0);
    expect(screen.queryByTestId('leave-line')).toBeNull();
  });
});

describe('at the venue the night comes first', () => {
  const song = { id: 'r1', song_id: 's1', set_number: 1, position: 1, song: { title: 'Glory Days', artist: '', duration_seconds: 240 } };
  beforeEach(() => {
    setlist.rows = [song];
    setTravelStart({ label: '118 Kent Ave' }, 'me');
  });
  /** What the page says first, top down. */
  const order = () =>
    [...document.querySelectorAll('[data-testid="gig-day-card"], [data-testid="music-display"], [data-testid="gig-getting-in"], [data-testid="detail-tiles"]')]
      .map((e) => e.getAttribute('data-testid'));
  const open = async (over: Partial<EventData> = {}) => {
    render(page({ setlistId: 'sl-1', ...over } as Partial<EventData>));
    await waitFor(() => expect(screen.getByTestId('music-display')).toBeTruthy());
    await flush();
  };

  it('before the load-in the page is about getting there, as it was', async () => {
    at(21, 14, 59);
    await open();
    expect(order()).toEqual(['gig-day-card', 'gig-getting-in', 'detail-tiles', 'music-display']);
  });

  it.each([
    ['from the load-in', 15, 0, {}],
    ['with no load-in, from the soundcheck', 16, 30, { loadInTime: undefined }],
    ['with only a show time, from half an hour before it', 20, 0, { loadInTime: undefined, soundcheckTime: undefined }],
  ])('%s: the setlist under the times, then getting in, then the evening', async (_w, h, m, over) => {
    at(21, h, m);
    await open(over as Partial<EventData>);
    expect(order()).toEqual(['gig-day-card', 'music-display', 'gig-getting-in', 'detail-tiles']);
    expect(screen.queryByTestId('tile-travel')).toBeNull();
  });

  it('once the show is on, the way in is gone and the setlist stays on top', async () => {
    at(21, 21);
    await open();
    expect(order()).toEqual(['gig-day-card', 'music-display', 'detail-tiles']);
  });
});

// Left for from the first gig, not from home: no time to leave is given.
describe('the second gig of a day', () => {
  const first = gig({ id: 2, eventId: 'evt-0', title: 'Lunch set', loadInTime: '10:00', soundcheckTime: undefined, time: '11:00', endTime: '12:00', myAnswer: 'in' } as unknown as Partial<EventData>);
  const open = async () => {
    setTravelStart({ label: '118 Kent Ave' }, 'me');
    render(page({}, { allEvents: [first, gig({ myAnswer: 'in' } as unknown as Partial<EventData>)] }));
    await flush();
    await flush();
  };

  it('days before: how far it is, and no time to leave', async () => {
    at(16, 10);
    await open();
    await waitFor(() => expect(screen.getByTestId('tile-travel').textContent).toContain('2 h by car'));
    expect(screen.getByTestId('tile-travel').textContent).not.toMatch(/Leave/);
    fireEvent.click(screen.getByTestId('tile-travel'));
    const sheet = within(await screen.findByRole('dialog'));
    expect(sheet.queryByText(/^Leave (by|around|now)$/)).toBeNull();
    expect(sheet.getByText('This is from your start: you have another gig first that day.')).toBeTruthy();
    expect(sheet.queryByText(/every gig you play/)).toBeNull();
  });

  it('on the day: the same, with no “Leave by”', async () => {
    at(21, 12, 30);
    await open();
    await waitFor(() => expect(screen.getByTestId('tile-travel').textContent).toContain('2 h by car'));
    expect(screen.queryByTestId('leave-how')).toBeNull();
    expect(screen.queryByText(/^Leave/)).toBeNull();
  });
});

// A tablet's overview is in two columns: WebKit drew the cards over a full-width row that came in by itself.
describe('on a tablet', () => {
  it('what concerns them is in the tabs’ own full-width block, there from the start', async () => {
    layout.wide = true;
    at(21, 10);
    render(page());
    await flush();
    const tabs = screen.getByRole('tablist', { name: 'Gig workspace' });
    expect(tiles().parentElement!.contains(tabs)).toBe(true);
    expect(tiles().parentElement!.contains(screen.getByTestId('gig-day-card'))).toBe(true);
    expect(tiles().parentElement!.className).toContain('[column-span:all]');
    expect(tiles().parentElement!.querySelector('[data-board-card]')).toBeNull();
  });
});
