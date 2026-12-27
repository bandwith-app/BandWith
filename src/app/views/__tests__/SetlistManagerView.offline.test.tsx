import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// Partner, 12-11: with no signal Repertoire said "Songs 0". What it loaded is
// kept on the device and opens from there. Made-up band (New York).

vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  isDemoMode: false,
  getSessionOfflineSafe: async () => ({ session: { user: { id: 'me' } }, offline: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlists: vi.fn(), getSetlist: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  ...svc,
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(), getSongUsage: vi.fn(async () => null),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { readRepertoire } from '@/lib/offline/repertoire';
import { queueLiveOp, readLiveOutbox, writeLiveOutbox } from '@/lib/liveOutbox';
import { getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { reportNetworkStatus } from '@/lib/offline/networkState';

const song = { id: 'song-a', band_id: 'band-1', title: 'Harlem Nocturne', artist: 'Trad.', duration_seconds: 200, status: 'ready', genre: null, lyrics: 'Deep in the night' };
const setlist = {
  id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 1, is_template: false, created_at: '', updated_at: '',
  rows: [{ id: 'row-1', setlist_id: 'sl-a', song_id: 'song-a', position: 1, set_number: 1, created_at: '' }],
};
const noSignal = { data: null, error: new TypeError('Failed to fetch') };

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const online = async () => {
  svc.getSongs.mockResolvedValue({ data: [song], error: null });
  svc.getSetlists.mockResolvedValue({ data: [setlist], error: null });
  render(<SetlistManagerView onClose={() => {}} />);
  await screen.findByText('Harlem Nocturne');
  await waitFor(async () => expect((await readRepertoire('me', 'band-1'))?.songs).toHaveLength(1));
  cleanup();
};

describe('Repertoire with no signal', () => {
  it('opens the songs kept on the device, lyrics included, with no error', async () => {
    await online();
    svc.getSongs.mockResolvedValue(noSignal);
    svc.getSetlists.mockResolvedValue(noSignal);
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harlem Nocturne')).toBeTruthy();
    expect(screen.queryByText(/could not load|no internet|offline/i)).toBeNull();
    expect((await readRepertoire('me', 'band-1'))?.songs[0].lyrics).toBe('Deep in the night');
  });

  it('a signal that never answers: the kept songs show all the same', async () => {
    await online();
    svc.getSongs.mockReturnValue(new Promise(() => {}));
    svc.getSetlists.mockReturnValue(new Promise(() => {}));
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harlem Nocturne')).toBeTruthy();
  });

  it('a setlist opens in its order, even if it was never opened before', async () => {
    await online();
    svc.getSongs.mockResolvedValue(noSignal);
    svc.getSetlists.mockResolvedValue(noSignal);
    svc.getSetlist.mockResolvedValue(noSignal);
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(await screen.findByDisplayValue('Rooftop Session')).toBeTruthy();
    expect((await screen.findAllByText('Harlem Nocturne')).length).toBeGreaterThan(0);
  });

  it('nothing kept yet and no signal: says so', async () => {
    svc.getSongs.mockResolvedValue(noSignal);
    svc.getSetlists.mockResolvedValue(noSignal);
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(() => expect(screen.getAllByRole('alert').length + screen.queryAllByRole('status').length).toBeGreaterThan(0));
  });

  describe('a setlist whose order was changed in Live with no signal', () => {
    const songs = ['Harlem Nocturne', 'Night Ferry', 'Paper Boats'].map((title, i) => ({ ...song, id: `s${i}`, title }));
    const rows = songs.map((s, i) => ({ id: `r${i}`, setlist_id: 'sl-a', song_id: s.id, position: i + 1, set_number: 1, created_at: '' }));
    const list = { ...setlist, song_count: 3, rows };
    const order = [2, 0, 1].map((n, i) => ({ id: `r${n}`, setlist_id: 'sl-a', song_id: `s${n}`, position: i + 1, set_number: 1 }));
    const open = async () => {
      svc.getSongs.mockResolvedValue({ data: songs, error: null });
      svc.getSetlists.mockResolvedValue({ data: [list], error: null });
      svc.getSetlist.mockResolvedValue({ data: { ...list, songs: rows.map((r, i) => ({ ...r, song: songs[i] })) }, error: null });
      queueLiveOp('me', { kind: 'order', setlistId: 'sl-a', eventId: 'e1', rows: order, before: rows.map((r) => ({ id: r.id, songId: r.song_id, setNumber: 1 })) });
      render(<SetlistManagerView onClose={() => {}} />);
      fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
      fireEvent.click(await screen.findByText('Rooftop Session'));
      await screen.findByRole('button', { name: 'Edit' });
    };
    const shown = () => {
      const text = document.body.textContent ?? '';
      return songs.map((s) => s.title).sort((a, b) => text.lastIndexOf(a) - text.lastIndexOf(b));
    };
    afterEach(() => {
      writeLiveOutbox('me', []);
      reportNetworkStatus(true);
    });

    it('opens in that order, and as the server has it once it is let go', async () => {
      await open();
      await waitFor(() => expect(shown()).toEqual(['Paper Boats', 'Harlem Nocturne', 'Night Ferry']));
      writeLiveOutbox('me', []);
      await waitFor(() => expect(shown()).toEqual(['Harlem Nocturne', 'Night Ferry', 'Paper Boats']));
    });

    it('changed and saved here: one save, over the setlist the order was made on, and the order alone is let go', async () => {
      setOfflineQueueUser('me');
      await open();
      await waitFor(() => expect(shown()[0]).toBe('Paper Boats'));
      reportNetworkStatus(false);
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.change(await screen.findByDisplayValue('Rooftop Session'), { target: { value: 'Rooftop at sunset' } });
      fireEvent.click(await screen.findByRole('button', { name: /^Save/ }));
      await waitFor(async () => expect(await getPendingMutations()).toHaveLength(1));
      const payload = (await getPendingMutations())[0].payload as { songs: { id: string }[]; expected: { songs: { id: string }[] } };
      expect(payload.songs.map((s) => s.id)).toEqual(['r2', 'r0', 'r1']);
      expect(payload.expected.songs.map((s) => s.id)).toEqual(['r0', 'r1', 'r2']);
      expect(readLiveOutbox('me')).toEqual([]);
    });
  });
});
