import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

// Dec 21 (compared with the drawing of 60): a repertoire that couldn't be read said
// "No songs in library" and offered "Add first song", next to the error.

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));

const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlists: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: svc.getSongs, getSetlists: svc.getSetlists, getSetlist: vi.fn(),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';

const refused = { data: null, error: { code: 'XX000', message: 'boom' } };
const song = { id: 'song-a', band_id: 'band-1', title: 'Harbor Song', artist: 'Trad.', duration_seconds: 200, status: 'ready', genre: null };
afterEach(cleanup);

describe('SetlistManagerView: the repertoire could not be read', () => {
  it('says so once, with Try again, never "No songs" or "No setlists", and no count of 0', async () => {
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue(refused);
    render(<SetlistManagerView onClose={() => {}} />);
    const box = await screen.findByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(box.textContent).toContain('Could not load your songs and setlists');
    expect(screen.queryByText('No songs in library')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add first song' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^setlists/i }));
    expect(screen.getByRole('button', { name: /^setlists/i }).textContent).not.toMatch(/0/);
    expect(screen.queryByText('No setlists yet')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create first setlist' })).toBeNull();

    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    // Read now: really none.
    expect(await screen.findByText('No setlists yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^songs/i }));
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('only the songs failed: the setlists are there', async () => {
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue({ data: [{ id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 1 }], error: null });
    render(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your songs and setlists');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^setlists/i })));
    expect(screen.getByText('Rooftop Session')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
