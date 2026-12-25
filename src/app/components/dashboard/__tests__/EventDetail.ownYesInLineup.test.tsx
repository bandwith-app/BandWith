import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, within, fireEvent } from '@testing-library/react';

// Emulator gate 12-22: the gig stays open on a yes (case 77), and its lineup kept saying
// "4 of 5 confirmed" beside "Your answer: Going" until the server's live update came.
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
const lineup = vi.hoisted(() => ({ rows: [] as { userId: string; name: string; status: string }[] }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: lineup.rows, loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: vi.fn() }),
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

const ev = { id: 1, eventId: 'evt-a', eventType: 'gig', band_id: 'band-1', title: 'Hudson Valley Wedding', status: 'CONFIRMED', date: '2099-12-12', time: '19:30', location: 'Glenwood Manor, Hudson', price: '2400', members: [], color: '#000' } as unknown as EventData;
const people = (mine: string) => [
  { userId: 'u-1', name: 'Leo Marsh', initials: 'LM', role: 'Guitar', fee: 0, status: mine },
  { userId: 'u-2', name: 'Emma Stone', initials: 'ES', role: 'Vocals', fee: 0, status: 'confirmed' },
];
// A done row that opens says so to screen readers too (307): ". Done".
const count = () => screen.getByText(/^Lineup · /).textContent;
type Props = Partial<React.ComponentProps<typeof EventDetail>>;
const page = (over: Props) => <EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" onDecline={vi.fn(async () => {})} event={ev} {...over} />;

afterEach(cleanup);

/** The gig with my answer still to give; ACCEPT tapped, the server's answer not here yet. */
async function accept() {
  lineup.rows = people('pending');
  const onAccept = vi.fn(async () => {});
  const { rerender } = render(page({ userResponse: 'pending', onAccept }));
  await waitFor(() => expect(count()).toBe('Lineup · 1 of 2 confirmed'));
  fireEvent.click(within(screen.getByTestId('ed-answer-bar')).getByRole('button', { name: "I'm in" }));
  await waitFor(() => expect(onAccept).toHaveBeenCalled());
  return (over: Props) => rerender(page({ onAccept, ...over }));
}

describe('EventDetail: my yes counts in the lineup at once', () => {
  it('a yes given on the page: the lineup counts it, before it is read again', async () => {
    const show = await accept();
    show({ userResponse: 'accepted' });
    await waitFor(() => expect(count()).toBe('Lineup · 2 of 2 confirmed. Done'));
  });

  it('I\'m in, in place of an old "maybe" counts too', async () => {
    lineup.rows = people('maybe');
    const onRespond = vi.fn(async () => {});
    const { rerender } = render(page({ userResponse: 'maybe', onRespond }));
    await waitFor(() => expect(count()).toBe('Lineup · 1 of 2 confirmed'));
    fireEvent.click(within(screen.getByTestId('ed-answer-bar')).getByText("I'm in"));
    await waitFor(() => expect(onRespond).toHaveBeenCalledWith('confirmed'));
    rerender(page({ userResponse: 'accepted', onRespond }));
    await waitFor(() => expect(count()).toBe('Lineup · 2 of 2 confirmed. Done'));
  });

  it('a yes waiting for the signal, or refused, is not counted', async () => {
    const show = await accept();
    show({ userResponse: 'accepted', rsvpWaiting: 'confirmed' });
    expect(count()).toBe('Lineup · 1 of 2 confirmed');
    show({ userResponse: 'pending' });
    expect(count()).toBe('Lineup · 1 of 2 confirmed');
  });

  it('the lineup read again stands: asked again after a new date', async () => {
    const show = await accept();
    show({ userResponse: 'accepted' });
    await waitFor(() => expect(count()).toBe('Lineup · 2 of 2 confirmed. Done'));
    lineup.rows = people('pending');
    show({ userResponse: 'accepted' });
    expect(count()).toBe('Lineup · 1 of 2 confirmed');
  });
});
