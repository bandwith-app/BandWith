import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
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

// A tapped chip on the gig page's jump row stays lit while its smooth scroll
// heads to the section. A slow phone (or a busy CI runner) can pause that
// scroll for more than the 400 ms rest check: the lock dropped mid-way, and
// where the page then stopped, a short section lit the one below it
// (gig-jump-row.spec "RIDER & STAGE once the page settled" got SETLIST, 12-16).

const ev = (): EventData => ({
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
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

/** jsdom has no layout: a 800 px view over 3000 px; Money at 900, Rider & stage at 1500 (a short card), Setlist from 1700 to the end. */
function layOut(scroller: HTMLElement) {
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 800 });
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 3000 });
  scroller.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 0, width: 0, height: 800, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  // Money: the fee card (no title of its own); the others: the section under their title.
  const money = Array.from(scroller.querySelectorAll('section')).find((s) => /band fee/i.test(s.textContent ?? '') && !s.querySelector('h2')) as HTMLElement;
  const titled = (title: string) =>
    Array.from(scroller.querySelectorAll('section')).find((s) => s.querySelector('h2')?.textContent?.trim().startsWith(title)) as HTMLElement;
  const place = (el: HTMLElement, abs: number, height: number) => {
    el.getBoundingClientRect = () => {
      const top = abs - scroller.scrollTop;
      return { top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
  };
  place(money, 900, 500);
  place(titled('RIDER & STAGE'), 1500, 150);
  place(titled('SETLIST'), 1700, 1300);
}

const scrollTo = (scroller: HTMLElement, top: number) => {
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
};

describe('EventDetail · a tapped chip holds through a slow smooth scroll', () => {
  it('Rider & stage tapped from the bottom stays lit when the scroll pauses on the way', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    const scroller = document.querySelector('.bw-ed-scroll') as HTMLElement;
    scrollTo(scroller, 400);
    const nav = await screen.findByRole('navigation', { name: 'Gig workspace' });
    layOut(scroller);
    const lit = () => within(nav).getByRole('button', { current: 'location' }).textContent;

    scrollTo(scroller, 2200); // the bottom
    expect(lit()).toBe('SETLIST');

    vi.useFakeTimers();
    scroller.scrollTo = (() => {}) as unknown as typeof scroller.scrollTo; // the test moves the page itself
    fireEvent.click(within(nav).getByRole('button', { name: 'RIDER & STAGE' }));
    expect(lit()).toBe('RIDER & STAGE');
    // The smooth scroll starts up the page…
    act(() => scrollTo(scroller, 2000));
    // …the phone is busy: no frame, no scroll event for half a second…
    act(() => vi.advanceTimersByTime(500));
    // …then it carries on to Rider & stage and stops there (its card is short: Setlist's title is high on the screen too).
    act(() => scrollTo(scroller, 1700));
    act(() => scrollTo(scroller, 1492));
    act(() => vi.advanceTimersByTime(1500));
    expect(lit()).toBe('RIDER & STAGE');
  });

  it('a jump the page stops short of still lets the row follow the page', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Harbor Lights/i })).toBeTruthy());
    const scroller = document.querySelector('.bw-ed-scroll') as HTMLElement;
    scrollTo(scroller, 400);
    const nav = await screen.findByRole('navigation', { name: 'Gig workspace' });
    layOut(scroller);
    const lit = () => within(nav).getByRole('button', { current: 'location' }).textContent;

    vi.useFakeTimers();
    scroller.scrollTo = (() => {}) as unknown as typeof scroller.scrollTo;
    fireEvent.click(within(nav).getByRole('button', { name: 'SETLIST' }));
    // The reader stops the page on the way down, Money's title near the top.
    act(() => scrollTo(scroller, 850));
    act(() => vi.advanceTimersByTime(1500));
    expect(lit()).toBe('MONEY');
  });
});
