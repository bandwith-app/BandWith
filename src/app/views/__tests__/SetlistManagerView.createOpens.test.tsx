import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

// A new setlist is empty, so "Create setlist" opens it with the song picker
// (before, it went back to the list and the next step was a guess).
// Made-up band (New York).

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
  SongPicker: (p: any) => <div><p>picker for {p.overline}</p></div>,
}));

const songs = [
  { id: 'song-a', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 200, status: 'ready', genre: null },
];
const svc = vi.hoisted(() => ({ createSetlist: vi.fn(), getSetlist: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: songs, error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 1 }], error: null })),
  getSetlist: svc.getSetlist,
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: svc.createSetlist, updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';

afterEach(() => {
  cleanup();
  svc.createSetlist.mockReset();
  svc.getSetlist.mockReset();
});

async function createWedding() {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /^setlists/i }));
  await screen.findByText('Rooftop Session');
  fireEvent.click(screen.getAllByRole('button', { name: /new setlist/i })[0]);
  fireEvent.change(await screen.findByLabelText(/setlist name/i), { target: { value: 'Brooklyn wedding' } });
  const sheet = screen.getByRole('dialog');
  fireEvent.click(within(sheet).getByRole('button', { name: /create setlist/i }));
}

describe('Create setlist opens the new setlist', () => {
  it('opens the editor and the song picker for it', async () => {
    svc.createSetlist.mockResolvedValueOnce({ data: { id: 'sl-new', band_id: 'band-1', name: 'Brooklyn wedding', song_count: 0 }, error: null });
    svc.getSetlist.mockResolvedValueOnce({ data: { id: 'sl-new', band_id: 'band-1', name: 'Brooklyn wedding', song_count: 0, songs: [] }, error: null });
    await createWedding();
    expect(await screen.findByDisplayValue('Brooklyn wedding')).toBeTruthy();
    expect(await screen.findByText('picker for Brooklyn wedding')).toBeTruthy();
    expect(svc.getSetlist).toHaveBeenCalledWith('sl-new');
  });

  it('no picker when the new setlist cannot be loaded', async () => {
    svc.createSetlist.mockResolvedValueOnce({ data: { id: 'sl-new', band_id: 'band-1', name: 'Brooklyn wedding', song_count: 0 }, error: null });
    svc.getSetlist.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await createWedding();
    expect(await screen.findByText(/could not load this setlist|boom/i)).toBeTruthy();
    expect(screen.queryByText(/picker for/)).toBeNull();
  });
});
