import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, waitFor } from '@testing-library/react';

// Offline study, Dec 24: a gig never opened with a signal has no live pack, and Live opened with
// "0 songs", though its setlist and songs were on the phone (the band's kept repertoire).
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
  return {
    ...actual,
    // The network never answers until the test says so.
    fetchSetlistRows: vi.fn(() => new Promise((resolve) => (net.answer = resolve))),
    readPack: vi.fn(async () => null),
    readPackBySetlist: vi.fn(async () => null),
    packOpenedEvent: vi.fn(async () => undefined),
  };
});
vi.mock('@/lib/offline/repertoire', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/repertoire')>()),
  readRepertoire: async (_u: string, bandId: string) =>
    bandId === 'band-1'
      ? {
          savedAt: Date.parse('2099-12-11T20:00:00.000Z'),
          songs: [{ id: 's1', title: 'Harbor Lights' }],
          setlists: [{ id: 'sl-a', name: 'Friday', rows: [{ id: 'ss1', song_id: 's1', set_number: 1, position: 1 }] }],
        }
      : null,
}));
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
import { queueLiveOp, writeLiveOutbox } from '@/lib/liveOutbox';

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

describe('EventDetail: no live pack, the kept repertoire has the setlist', () => {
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
  });
});

// Update proof, Dec 26: 1.1.0 closed in Live with a new order waiting; 2.0 opened with no signal showed the old one.
describe('EventDetail: an order made in Live waits for signal', () => {
  const rows = ['Harbor Lights', 'Paper Boats', 'Night Ferry'].map((title, i) => ({ id: `ss${i + 1}`, song_id: `s${i + 1}`, set_number: 1, position: i + 1, song: { title } }));
  const moved = [2, 0, 1].map((n, i) => ({ id: rows[n].id, setlist_id: 'sl-a', song_id: rows[n].song_id, set_number: 1, position: i + 1 }));
  /** Which of the two comes first on the page (it folds the ones in between). */
  const first = () => {
    const text = document.body.textContent ?? '';
    return text.indexOf('Night Ferry') < text.indexOf('Harbor Lights') ? 'Night Ferry' : 'Harbor Lights';
  };
  afterEach(() => localStorage.clear());

  it('the gig opens in that order, and in the saved one once it is let go', async () => {
    queueLiveOp('u-1', { kind: 'order', setlistId: 'sl-a', rows: moved, before: [] });
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig} />);
    await act(async () => {
      net.answer?.({ rows, error: null });
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(screen.queryAllByText('Night Ferry').length).toBeGreaterThan(0));
    expect(first()).toBe('Night Ferry');
    act(() => void writeLiveOutbox('u-1', []));
    await act(async () => {
      net.answer?.({ rows, error: null });
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(first()).toBe('Harbor Lights'));
  });

  it('an order made while the page is open shows on it', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig} />);
    await act(async () => {
      net.answer?.({ rows, error: null });
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(first()).toBe('Harbor Lights'));
    act(() => void queueLiveOp('u-1', { kind: 'order', setlistId: 'sl-a', rows: moved, before: [] }));
    await waitFor(() => expect(first()).toBe('Night Ferry'));
  });
});
