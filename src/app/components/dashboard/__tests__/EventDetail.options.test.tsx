import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

// U2.2 part 2 · One Options sheet ("…") on the event page for every role:
// edit, calendar, revert to quote, delete / drop out leave the page body and
// the header. Phones also get the Overview · Setlist · Rider & stage · Money
// jump row in the pinned bar.
const saved = vi.hoisted(() => ({ quotes: null as null | Record<string, unknown>[] }));
vi.mock('@/lib/supabase', () => {
  const builder = (table?: unknown) => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: table === 'quotes' ? saved.quotes : null, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => (table?: unknown) => builder(table) }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: [], loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null,
  }),
}));
// The calendar sheet's link: no server here.
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useEventCalendarToken: () => ({ token: null, loading: false, legacy: false }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev = (extra: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: '0b5f2c1e-7d3a-4c9b-8e21-5a6f7c8d9e01',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Harbor Lights',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '21:00',
  location: 'Harbor Lights Bar, Hoboken',
  price: '3000',
  members: [],
  color: '#000',
  ...extra,
});

const header = () => document.querySelector('.bw-ed-topbar') as HTMLElement;
const openOptions = async () => {
  await waitFor(() => expect(within(header()).getByRole('button', { name: 'Options' })).toBeTruthy());
  fireEvent.click(within(header()).getByRole('button', { name: 'Options' }));
  return screen.findByRole('dialog', { name: /Options/ });
};
const rows = (sheet: HTMLElement) => within(sheet).getAllByRole('button').map((b) => b.getAttribute('data-action')).filter(Boolean);

/** The gig came from a quote. */
const fromAQuote = () => {
  saved.quotes = [{ id: 'q-1', status: 'sent', converted_to_event_id: '0b5f2c1e-7d3a-4c9b-8e21-5a6f7c8d9e01', musicians: [] }];
};
afterEach(() => {
  cleanup();
  saved.quotes = null;
});

describe('EventDetail · one Options sheet (U2.2 part 2)', () => {
  it('admin, upcoming gig: edit, calendar, share, revert and delete are in Options, not on the page', async () => {
    fromAQuote();
    render(
      <EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} onRevertQuote={vi.fn()} onEdit={vi.fn()} />,
    );
    const sheet = await openOptions();
    expect(rows(sheet)).toEqual(['live', 'edit', 'calendar', 'calendar-google', 'share', 'revert', 'delete']);
    expect(within(sheet).getByRole('button', { name: 'Edit title, date & times' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: /Delete this gig/ })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: /Close/ }));
    // Nothing of it left in the header or the page body.
    expect(within(header()).queryByRole('button', { name: 'Edit title, date & times' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'REVERT TO QUOTE' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'DELETE THIS GIG' })).toBeNull();
    expect(screen.queryByTestId('add-to-calendar')).toBeNull();
  });

  it('a gig written from scratch has no Revert to quote: it never was one', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} onRevertQuote={vi.fn()} onEdit={vi.fn()} />);
    const sheet = await openOptions();
    await new Promise((r) => setTimeout(r, 50));
    expect(rows(sheet)).toEqual(['live', 'edit', 'calendar', 'calendar-google', 'share', 'delete']);
  });

  it('Revert to quote asks first, then reverts', async () => {
    fromAQuote();
    const onRevertQuote = vi.fn();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} onRevertQuote={onRevertQuote} />);
    fireEvent.click(within(await openOptions()).getByRole('button', { name: 'Revert to quote' }));
    const ask = await screen.findByRole('dialog', { name: 'Revert to quote?' });
    expect(within(ask).getAllByRole('button', { name: 'Keep the gig' }).length).toBeGreaterThan(0);
    fireEvent.click(within(ask).getByRole('button', { name: 'Revert to quote' }));
    await waitFor(() => expect(onRevertQuote).toHaveBeenCalled());
  });

  it('Delete asks first, naming the gig, then deletes', async () => {
    const onDelete = vi.fn();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={onDelete} />);
    fireEvent.click(within(await openOptions()).getByRole('button', { name: /Delete this gig/ }));
    const ask = await screen.findByRole('dialog', { name: 'Delete Harbor Lights?' });
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Confirm delete' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0][0]).toBeUndefined();
  });

  it('the calendar is two rows named for what they do, after Edit (walk C11)', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    const sheet = await openOptions();
    expect(within(sheet).getByRole('button', { name: "Add to this device's calendar" })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Add to Google Calendar' })).toBeTruthy();
    expect(rows(sheet).filter((k) => k?.startsWith('calendar'))).toEqual(['calendar', 'calendar-google']);
  });

  it('a member on a gig: Live, calendar and Drop out only; Drop out asks, then answers no', async () => {
    const onDecline = vi.fn(async () => {});
    render(
      <EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={ev()} userResponse="accepted" canRespond onDecline={onDecline} onDelete={vi.fn()} onRevertQuote={vi.fn()} />,
    );
    const sheet = await openOptions();
    expect(rows(sheet)).toEqual(['live', 'calendar', 'calendar-google', 'drop']);
    expect(screen.queryByRole('button', { name: 'DROP OUT' })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Drop out of this gig' }));
    const ask = await screen.findByRole('dialog', { name: 'Drop out?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Confirm drop' }));
    await waitFor(() => expect(onDecline).toHaveBeenCalled());
  });

  it('a member on a rehearsal: Drop out of this rehearsal', async () => {
    render(
      <EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={ev({ eventType: 'rehearsal', status: 'REHEARSAL', price: '0' })} userResponse="accepted" canRespond onDecline={vi.fn(async () => {})} />,
    );
    const sheet = await openOptions();
    expect(within(sheet).getByRole('button', { name: 'Drop out of this rehearsal' })).toBeTruthy();
  });

  it('a past gig: admins remove it from the archive; members have no Options', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ date: '2020-11-28' })} onDelete={vi.fn()} />);
    const sheet = await openOptions();
    // The title and times can still be put right; the rest is history.
    expect(rows(sheet)).toEqual(['edit', 'delete']);
    expect(within(sheet).getByRole('button', { name: 'Remove from archive' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'REMOVE FROM ARCHIVE' })).toBeNull();
    cleanup();
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={ev({ date: '2020-11-28' })} userResponse="accepted" />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    expect(within(header()).queryByRole('button', { name: 'Options' })).toBeNull();
  });
});

describe('EventDetail · phone jump row in the pinned bar (U2.2 part 2)', () => {
  const scrollPage = () => {
    const scroller = document.querySelector('.bw-ed-scroll') as HTMLElement;
    scroller.scrollTop = 400;
    fireEvent.scroll(scroller);
    return scroller;
  };

  it('admins: Overview · Setlist · Money, as on a tablet, and a tap scrolls to that section', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    const scroller = scrollPage();
    const nav = await screen.findByRole('navigation', { name: 'Gig workspace' });
    const names = within(nav).getAllByRole('button').map((b) => b.textContent);
    expect(names[0]).toBe('OVERVIEW');
    expect(names[1]).toBe('SETLIST');
    expect(names[names.length - 1]).toBe('MONEY');
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo as unknown as typeof scroller.scrollTo;
    fireEvent.click(within(nav).getByRole('button', { name: 'SETLIST' }));
    expect(scrollTo).toHaveBeenCalled();
    fireEvent.click(within(nav).getByRole('button', { name: 'OVERVIEW' }));
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));
  });

  it('the chips follow the sections down the page (12-12: Setlist went to the bottom, Money to the top)', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    const scroller = scrollPage();
    const nav = await screen.findByRole('navigation', { name: 'Gig workspace' });
    // jsdom has no layout: give every section its place in the page, 100 px apart.
    const sections = Array.from(scroller.querySelectorAll('section'));
    sections.forEach((el, i) => {
      el.getBoundingClientRect = () => ({ top: 1000 + i * 100, bottom: 1080 + i * 100, left: 0, right: 0, width: 0, height: 80, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    });
    const tops: number[] = [];
    scroller.scrollTo = ((o: ScrollToOptions) => tops.push(o.top ?? 0)) as unknown as typeof scroller.scrollTo;
    for (const b of within(nav).getAllByRole('button')) fireEvent.click(b);
    expect(tops.length).toBeGreaterThan(2);
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  });

  it('members who play it: their page is short, no jump row', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={ev()} userResponse="accepted" canRespond onDecline={vi.fn(async () => {})} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    scrollPage();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('navigation', { name: 'Gig workspace' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'MONEY' })).toBeNull();
  });

  it('rehearsals have no jump row', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ eventType: 'rehearsal', status: 'REHEARSAL', price: '0' })} onDelete={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    scrollPage();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('navigation', { name: 'Gig workspace' })).toBeNull();
  });
});
