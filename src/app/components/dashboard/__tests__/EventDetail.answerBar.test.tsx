import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, within, fireEvent } from '@testing-library/react';

// P3 (28 Nov): a pending answer sits in a bar fixed to the bottom of the
// event, not below a tall hero where a phone has to scroll to reach it.
const rows = vi.hoisted(() => ({
  'sl-a': [{ song: { title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 276, key: 'F#m' } }],
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
          const p = Promise.resolve({ data, error: null });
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
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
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

const ev = (over: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: 'evt-a',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'The Loft, Brooklyn',
  price: '2400',
  members: [],
  color: '#000',
  ...over,
});

afterEach(cleanup);

const bar = () => screen.queryByTestId('ed-answer-bar');
const base = { onClose: vi.fn(), isAdmin: false, currentUserId: 'u-1', onAccept: vi.fn(async () => {}), onDecline: vi.fn(async () => {}) };

describe('EventDetail answer bar', () => {
  it('a pending gig invite answers from a sticky bar at the bottom', () => {
    render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    const b = bar();
    expect(b).not.toBeNull();
    expect(b!.className).toMatch(/\bsticky\b/);
    expect(b!.className).toMatch(/\bbottom-0\b/);
    // Outside the content columns (two columns on a wide window).
    expect(b!.parentElement?.classList.contains('bw-ed-sheet')).toBe(true);
    expect(within(b!).getByRole('button', { name: 'ACCEPT' })).toBeTruthy();
    expect(within(b!).getByRole('button', { name: 'DECLINE' })).toBeTruthy();
    // Only once: no second card in the page.
    expect(screen.getAllByRole('button', { name: 'ACCEPT' })).toHaveLength(1);
  });

  it('ACCEPT in the bar answers the invite', async () => {
    render(<EventDetail {...base} event={ev()} userResponse="pending" />);
    fireEvent.click(within(bar()!).getByRole('button', { name: 'ACCEPT' }));
    await waitFor(() => expect(base.onAccept).toHaveBeenCalled());
  });

  it('a pending rehearsal asks GOING / CAN\'T in the bar', () => {
    render(<EventDetail {...base} event={ev({ eventType: 'rehearsal', status: 'REHEARSAL' })} userResponse="pending" />);
    const b = bar();
    expect(b).not.toBeNull();
    expect(within(b!).getByRole('radio', { name: 'GOING' })).toBeTruthy();
    expect(screen.getAllByRole('radio', { name: 'GOING' })).toHaveLength(1);
  });

  it('no bar once answered: the rehearsal card shows the answer in the page', () => {
    render(<EventDetail {...base} event={ev({ eventType: 'rehearsal', status: 'REHEARSAL' })} userResponse="accepted" />);
    expect(bar()).toBeNull();
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
  });

  it('no bar for the admin or a past event', () => {
    render(<EventDetail {...base} isAdmin event={ev()} userResponse="accepted" />);
    expect(bar()).toBeNull();
    cleanup();
    render(<EventDetail {...base} event={ev({ date: '2001-01-01' })} userResponse="pending" />);
    expect(bar()).toBeNull();
  });
});

describe('77: an admin who said yes sees it too', () => {
  it('shows "Your answer: Going" on a band gig', () => {
    render(<EventDetail {...base} isAdmin canRespond event={ev()} userResponse="accepted" />);
    expect(screen.getByTestId('ed-gig-answered').textContent).toContain('Going');
  });
  it('an admin with no place in the lineup sees no line', () => {
    render(<EventDetail {...base} isAdmin canRespond={false} event={ev()} userResponse="accepted" />);
    expect(screen.queryByTestId('ed-gig-answered')).toBeNull();
  });
});

// Re-review of #734, medium 2: an answer kept on this phone read as a saved, green "Going".
describe('an answer still to be sent never looks saved', () => {
  const line = () => screen.getByTestId('ed-gig-answered');
  const waits = /Going · sends when you’re online/;
  it('a yes on a band gig: said as sending, no green pill', () => {
    render(<EventDetail {...base} canRespond event={ev()} userResponse="accepted" rsvpWaiting="confirmed" />);
    expect(line().textContent).toMatch(waits);
    expect(line().querySelector('.bg-success')).toBeNull();
  });
  it('a no an admin gave, and a night of a residency', () => {
    render(<EventDetail {...base} isAdmin canRespond event={ev()} userResponse="declined" rsvpWaiting="declined" />);
    expect(line().textContent).toMatch(/Can't make it · sends when you’re online/);
    cleanup();
    render(<EventDetail {...base} canRespond event={ev({ seriesId: 's-1' })} userResponse="accepted" rsvpWaiting="confirmed" />);
    expect(line().textContent).toMatch(waits);
  });
  it('a rehearsal too', () => {
    render(<EventDetail {...base} canRespond event={ev({ eventType: 'rehearsal', status: 'REHEARSAL' })} userResponse="accepted" rsvpWaiting="confirmed" />);
    const card = screen.getByRole('button', { name: 'Change' }).closest('section')!;
    expect(card.textContent).toMatch(waits);
    expect(card.querySelector('.bg-success')).toBeNull();
  });
});
