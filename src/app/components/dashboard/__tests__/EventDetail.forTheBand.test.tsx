import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, within, fireEvent } from '@testing-library/react';

// "For the band" on the gig's page (359): what who plays needs to know.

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

const ev = (extra: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: '0b5f2c1e-7d3a-4c9b-8e21-5a6f7c8d9e02',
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

const card = () => screen.queryByTestId('gig-for-band');
const member = (event: EventData) => render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-2" event={event} />);

afterEach(cleanup);

describe('EventDetail · For the band', () => {
  it('says whether the night is indoors or out', () => {
    member(ev({ indoorOutdoor: 'outdoor' }));
    const text = card()!.textContent!;
    expect(text).toContain('Setting');
    expect(text).toContain('OUTDOOR');
  });

  it('keeps a note saved before with the parking in it, once', () => {
    member(ev({ notes: 'Park behind the kitchen, side door.' }));
    expect(screen.getAllByText('Park behind the kitchen, side door.')).toHaveLength(1);
    expect(card()!.textContent).not.toContain('Parking and entrance');
  });

  it('shows a member no part at all when there is nothing in it', () => {
    member(ev());
    expect(card()).toBeNull();
    expect(screen.queryByText('For the band')).toBeNull();
  });

  it('shows who can edit only the way to fill it in', () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onEdit={vi.fn()} />);
    const buttons = within(card()!).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Add sets, dress code, meal']);
    expect(card()!.textContent).not.toContain('Nothing added yet.');
    fireEvent.click(buttons[0]);
    expect(screen.getByRole('dialog', { name: /For the band/ })).toBeTruthy();
  });
});
