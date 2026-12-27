import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// Final audit of the offline queue (12-22), H4: Edit opened on a gig made offline, still waiting, asked
// the server for its to-dos and found none; what was added there replaced the ones it was made with.
// Made-up data (New York).
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Five' }, bands: [], isAdmin: true }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain, isDemoMode: false };
});
vi.mock('@/lib/services/songs', async (orig) => ({
  setlistOrder: (await orig<typeof import('@/lib/services/songs')>()).setlistOrder,
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: vi.fn(),
  deleteEventDraft: vi.fn(),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CreateEventModal } from '../CreateEventModal';
import { clearOfflineQueue, enqueueMutation, setOfflineQueueUser } from '@/lib/offline/syncQueue';

const gig = {
  id: 7, eventId: 'offline_ev_1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'club', date: '2099-11-13',
  time: '21:00', location: 'Pier 17', price: '1200', venueAddress: '89 South St, New York', venueCity: 'New York', indoorOutdoor: 'outdoor',
};

beforeEach(async () => {
  setOfflineQueueUser('u1');
  await clearOfflineQueue('u1');
});
afterEach(cleanup);

it('its to-dos and songs are in the form, and the save says which ones it showed', async () => {
  await enqueueMutation('create_event', {
    eventData: { id: 'offline_ev_1', title: 'Rooftop Session' }, memberIds: [], clientId: '33333333-3333-4333-8333-333333333333',
    extras: {
      tasks: { drafts: [{ title: 'Rent PA', clientId: 'c1' }], originalIds: [], eventDate: '2099-11-13' },
      setlist: { bandId: 'band-1', name: 'Set', clientId: 'sl1', songs: [{ song_id: 'A', position: 0, set_number: 1 }], names: { A: { title: 'Autumn Leaves', artist: 'Joseph Kosma' } } },
    },
  }, 'offline_ev_1');
  const onCreate = vi.fn(async (_data: any) => true);
  render(<CreateEventModal onClose={() => {}} onCreate={onCreate} editingEvent={gig as any} />);
  fireEvent.click(screen.getByText('Setlist, to-dos & notes'));
  await waitFor(() => expect(screen.getAllByText('Autumn Leaves').length).toBeGreaterThan(0));
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onCreate).toHaveBeenCalled());
  const sent = onCreate.mock.calls[0][0];
  expect(sent.tasks.map((x: any) => [x.id, x.title])).toEqual([['c1', 'Rent PA']]);
  expect(sent._originalTaskIds).toEqual(['c1']);
  expect(sent.setlist.flatMap((x: any) => x.songs.map((y: any) => y.songId))).toEqual(['A']);
  expect(sent._setlistExpected).toMatchObject({ id: 'sl1', songs: [{ song_id: 'A', set_number: 1 }] });
});

it('a waiting gig with no songs: the setlist can be edited at once', async () => {
  await enqueueMutation('create_event', { eventData: { id: 'offline_ev_1', title: 'Rooftop Session' }, memberIds: [] }, 'offline_ev_1');
  render(<CreateEventModal onClose={() => {}} onCreate={vi.fn()} editingEvent={gig as any} />);
  fireEvent.click(screen.getByText('Setlist, to-dos & notes'));
  expect(await screen.findByRole('button', { name: 'Add songs' })).toBeTruthy();
});
