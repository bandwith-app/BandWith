import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, waitFor, fireEvent } from '@testing-library/react';

// Two songs on the gig's setlist; every other query resolves empty.
const rows = vi.hoisted(() => ({
  'sl-a': [
    { id: 'r1', song_id: 's1', set_number: 1, position: 1, song: { title: 'O sole mio', artist: 'Traditional', duration_seconds: 200 } },
    { id: 'r2', song_id: 's2', set_number: 1, position: 2, song: { title: 'Volare', artist: 'Modugno', duration_seconds: 180 } },
  ],
}));
const mocks = vi.hoisted(() => ({
  replaceSetlistSongs: vi.fn(),
  notifySetlistSaved: vi.fn(),
  createSetlist: vi.fn(),
  getSetlists: vi.fn(),
  getSetlist: vi.fn(),
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    // The gig linked to its new setlist: the gig's row comes back (case 250).
    let linking = false;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'update') return () => ((linking = true), b);
        if (prop === 'then') {
          const data = linking ? [{ id: 'gig' }] : setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
          const p = Promise.resolve({ data, error: null });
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
vi.mock('@/lib/services/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songs')>()),
  replaceSetlistSongs: mocks.replaceSetlistSongs,
  createSetlist: mocks.createSetlist,
  getSetlists: mocks.getSetlists,
  getSetlist: mocks.getSetlist,
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: mocks.notifySetlistSaved }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }) }));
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

const rehearsal: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'New songs rehearsal',
  status: 'REHEARSAL',
  date: '2099-12-12',
  time: '19:30',
  location: 'Villa Clara',
  price: '2400',
  members: [],
  color: '#000',
  setlistId: undefined,
};

beforeEach(() => {
  mocks.getSetlists.mockResolvedValue({ data: [{ id: 'sl-a', name: 'Summer set', song_count: 2, band_id: 'band-1' }], error: null });
  mocks.getSetlist.mockResolvedValue({ data: { id: 'sl-a', songs: rows['sl-a'] }, error: null });
  mocks.createSetlist.mockResolvedValue({ data: { id: 'sl-new' }, error: null });
  mocks.notifySetlistSaved.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// 12-11 Duo pass: right after the first Save of a rehearsal's focus songs the sheet
// showed "Focus songs · 0" for a moment, until the events list brought the new id.
describe('EventDetail, first focus songs saved', () => {
  it('keeps the saved songs on screen while the new setlist id comes in', async () => {
    const onEventUpdated = vi.fn();
    render(<EventDetail event={rehearsal} onClose={vi.fn()} isAdmin currentUserId="u-1" onEventUpdated={onEventUpdated} />);
    fireEvent.click(await screen.findByRole('button', { name: /^EDIT: FOCUS SONGS$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /start from a saved setlist/i }));
    fireEvent.click(await screen.findByText('Summer set'));
    await waitFor(() => expect(screen.getAllByText(/Focus songs · 2/i).length).toBeGreaterThan(0));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    });
    expect(mocks.createSetlist).toHaveBeenCalledTimes(1);
    expect(onEventUpdated).toHaveBeenCalled();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.queryAllByText(/Focus songs · 0/i)).toHaveLength(0);
    expect(screen.getAllByText(/Focus songs · 2/i).length).toBeGreaterThan(0);
  });
});
