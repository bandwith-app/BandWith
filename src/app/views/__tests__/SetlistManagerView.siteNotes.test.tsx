import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// A setlist from the website shows what came with it: the description under
// the title and each song's note. No other setlist shows either. Made-up band.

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
const svc = vi.hoisted(() => ({ replaceSetlistSongs: vi.fn(), about: '', update: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: songs, error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 2 }], error: null })),
  getSetlist: vi.fn(async (id: string) => ({
    data: { id, band_id: 'band-1', name: 'Rooftop Session', song_count: 2, description: svc.about, songs: [
      { id: 'row-1', setlist_id: id, song_id: 'song-a', position: 1, set_number: 1, notes: 'Count in 2' },
      { id: 'row-2', setlist_id: id, song_id: 'song-b', position: 2, set_number: 1 },
    ] },
    error: null,
  })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: svc.update, deleteSetlist: vi.fn(),
  replaceSetlistSongs: svc.replaceSetlistSongs, bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { siteAbout } from '@/lib/siteSetlist';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
// The signed-in account, as the app sets it (saves look at its offline queue first, 317).
setOfflineQueueUser('me');

afterEach(() => {
  cleanup();
  svc.replaceSetlistSongs.mockReset();
});

const openSetlist = async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
  fireEvent.click(await screen.findByText('Rooftop Session'));
  await screen.findByText('Brooklyn Bridge');
};

// At 320 px and twice the text a row is narrow: the names go down a line, as in the one list.
it('a song and its artist are written whole in a setlist, never cut', async () => {
  svc.about = '';
  await openSetlist();
  for (const name of ['Brooklyn Bridge', 'Trad.']) {
    const el = [...document.querySelectorAll('[data-setlist-row] > span')].find((x) => x.textContent === name)!;
    expect(el.className, name).not.toMatch(/truncate|line-clamp/);
    expect(el.className, name).toContain('[overflow-wrap:anywhere]');
  }
});

describe('M3: what came from the website is on the setlist’s screen', () => {
  it('the description under the title, the whole of it on request, and the notes under their songs', async () => {
    svc.about = siteAbout(1, ['The Late Trains', 'Spring Fair'], ['Set 1 · Dinner · 60 min', 'Set 2 · Dance · 45 min', 'Set 3 · Encore']);
    await openSetlist();
    expect(screen.getByTestId('setlist-about').textContent).toContain('Set 1 · Dinner · 60 min');
    expect(screen.getByText('Count in 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy();
  });

  it('a setlist that did not come from there shows neither', async () => {
    svc.about = 'Private words';
    await openSetlist();
    expect(screen.queryByText(/Private words/)).toBeNull();
    expect(screen.queryByText('Count in 2')).toBeNull();
  });
});

describe('N7: the block under the title', () => {
  it('drops the set lines once the sets are not the ones that came', async () => {
    svc.about = siteAbout(3, ['The Late Trains'], ['Set 1 · Dinner · 60 min']);
    await openSetlist();
    expect(screen.getByTestId('setlist-about').textContent).toContain('The Late Trains');
    expect(screen.queryByText(/Dinner/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('an admin removes it while editing; the notes stay', async () => {
    svc.update.mockResolvedValue({ data: {}, error: null });
    svc.about = siteAbout(1, ['The Late Trains'], ['Set 1 · Dinner']);
    await openSetlist();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Remove' })).slice(-1)[0]);
    await waitFor(() => expect(svc.update).toHaveBeenCalledWith('sl-a', { description: siteAbout(0, [], []) }));
    await waitFor(() => expect(screen.queryByTestId('setlist-about')).toBeNull());
    expect(screen.getByText('Count in 2')).toBeTruthy();
  });
});
