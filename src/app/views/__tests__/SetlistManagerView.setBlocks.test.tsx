import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// 12-11 simpler sets: the Repertoire editor builds sets like a gig does.
// "New set" makes Set 2 and opens the picker for it; a song picked there
// that is in Set 1 moves (a song is in a setlist once). Made-up band (New York).

vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: any) => (
    <div>
      <p>picker for {p.overline}</p>
      <p>elsewhere: {Object.entries(p.elsewhere || {}).map(([k, v]) => `${k}=${v}`).join(',')}</p>
      <button type="button" onClick={() => p.onSelectMultiple([{ id: 'song-a', title: 'Empire State of Mind', artist: 'Jay-Z' }])}>
        picker: add Empire State of Mind
      </button>
    </div>
  ),
}));

const songs = [
  { id: 'song-a', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 200, status: 'ready', genre: null },
  { id: 'song-b', band_id: 'band-1', title: 'Brooklyn Bridge', artist: 'Trad.', duration_seconds: 180, status: 'ready', genre: null },
];
const svc = vi.hoisted(() => ({ replaceSetlistSongs: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: songs, error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 2 }], error: null })),
  getSetlist: vi.fn(async (id: string) => ({
    data: { id, band_id: 'band-1', name: 'Rooftop Session', song_count: 2, songs: [
      { id: 'row-1', setlist_id: id, song_id: 'song-a', position: 1, set_number: 1 },
      { id: 'row-2', setlist_id: id, song_id: 'song-b', position: 2, set_number: 1 },
    ] },
    error: null,
  })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: svc.replaceSetlistSongs, bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
// The signed-in account, as the app sets it (saves look at its offline queue first, 317).
setOfflineQueueUser('me');

afterEach(() => {
  cleanup();
  svc.replaceSetlistSongs.mockReset();
});

describe('Repertoire setlist editor: set blocks', () => {
  it('New set → Set 2; a song added there moves from Set 1 and saves as set 2', async () => {
    svc.replaceSetlistSongs.mockResolvedValueOnce({ error: null, previous: [] });
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    // Back stays in reach all the way down a long setlist, in reading and in editing.
    expect((await screen.findByRole('button', { name: 'Back to repertoire' })).parentElement!.classList.contains('sticky')).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByDisplayValue('Rooftop Session');
    expect(screen.queryByText(/add songs from library/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    expect(await screen.findByText('picker for Set 2')).toBeTruthy();
    expect(screen.getByText('elsewhere: song-a=Set 1,song-b=Set 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'picker: add Empire State of Mind' }));

    expect(await screen.findByRole('button', { name: 'Add songs to Set 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set 1 options' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual([
      { id: 'row-2', song_id: 'song-b', set_number: 1 },
      { id: 'row-1', song_id: 'song-a', set_number: 2 },
    ]);
  });

  it('a set removed from its ··· leaves the setlist', async () => {
    svc.replaceSetlistSongs.mockResolvedValueOnce({ error: null, previous: [] });
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByDisplayValue('Rooftop Session');
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(await screen.findByRole('button', { name: 'picker: add Empire State of Mind' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Set 1 options' }));
    fireEvent.click(await screen.findByRole('button', { name: /remove set/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Set 1 options' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual([{ id: 'row-1', song_id: 'song-a', set_number: 1 }]);
  });

  it('a song taken out and added again says its key: 188 gives it back the row it had, in another key', async () => {
    svc.replaceSetlistSongs.mockResolvedValueOnce({ error: null, previous: [] });
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByDisplayValue('Rooftop Session');
    fireEvent.click(screen.getAllByRole('button', { name: /^remove/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(await screen.findByRole('button', { name: 'picker: add Empire State of Mind' }));
    fireEvent.click(await screen.findByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual([
      { id: 'row-2', song_id: 'song-b', set_number: 1 },
      { song_id: 'song-a', set_number: 2, key: null },
    ]);
  });
});
