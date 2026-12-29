import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, waitFor } from '@testing-library/react';

// Codex review 12-13 A12: at a venue the connection often hangs (weak
// signal, Wi-Fi without internet) instead of failing. The setlist saved on
// this phone must show at once, not after the network gives up.
const net = vi.hoisted(() => ({
  answer: null as null | ((v: { rows: unknown[] | null; error: unknown }) => void),
}));
vi.mock('@/lib/supabase', () => {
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
  return { isDemoMode: false, supabase: new Proxy({}, { get: () => () => b }) };
});
vi.mock('@/lib/livePackStore', async (orig) => {
  const actual = await orig<typeof import('@/lib/livePackStore')>();
  const pack = {
    v: 1, eventId: 'evt-a', bandId: 'band-1', userId: 'u-1', setlistId: 'sl-a',
    event: { id: 'evt-a', band_id: 'band-1', title: 'Wedding', event_type: 'wedding', event_date: '2099-12-12', setlist_id: 'sl-a' },
    songs: [{ id: 'ss1', songId: 's1', title: 'Harbor Lights', setNumber: 1, position: 1 }],
    personal: {}, version: 'v', savedAt: '2099-12-11T20:00:00.000Z', expiresAt: '2099-12-14T00:00:00.000Z',
  };
  return {
    ...actual,
    // The network never answers until the test says so.
    fetchSetlistRows: vi.fn(() => new Promise((resolve) => (net.answer = resolve))),
    readPack: vi.fn(async () => pack),
    readPackBySetlist: vi.fn(async () => pack),
    packOpenedEvent: vi.fn(async () => undefined),
  };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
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

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Wedding Rossi',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'Villa Clara',
  price: '2400',
  members: [],
  color: '#000',
  setlistId: 'sl-a',
};

afterEach(cleanup);

describe('EventDetail: the setlist saved on this phone comes first', () => {
  it('shows the saved songs while the network hangs, then the server answer replaces them', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig} />);
    await waitFor(() => expect(screen.queryAllByText('Harbor Lights').length).toBeGreaterThan(0));
    // The network answers later with the current setlist.
    await act(async () => {
      net.answer?.({ rows: [{ id: 'ss2', song_id: 's2', set_number: 1, position: 1, song: { title: 'Paper Boats' } }], error: null });
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(screen.queryAllByText('Paper Boats').length).toBeGreaterThan(0));
    expect(screen.queryAllByText('Harbor Lights')).toHaveLength(0);
  });

  it('keeps the saved songs when the network fails after them', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig} />);
    await waitFor(() => expect(screen.queryAllByText('Harbor Lights').length).toBeGreaterThan(0));
    await act(async () => {
      net.answer?.({ rows: null, error: new Error('TypeError: Failed to fetch') });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryAllByText('Harbor Lights').length).toBeGreaterThan(0);
    // The signal goes and comes back: the server is asked again, by itself.
    net.answer = null;
    let on = false;
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => on });
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    on = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(net.answer).not.toBeNull());
    await act(async () => {
      net.answer?.({ rows: [{ id: 'ss2', song_id: 's2', set_number: 1, position: 1, song: { title: 'Paper Boats' } }], error: null });
    });
    await waitFor(() => expect(screen.queryAllByText('Paper Boats').length).toBeGreaterThan(0));
  });
});
