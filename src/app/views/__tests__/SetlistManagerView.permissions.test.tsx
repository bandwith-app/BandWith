import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

const band = vi.hoisted(() => ({ isAdmin: false }));
vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: band.isAdmin });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

const song = { id: 'song-1', band_id: 'band-1', title: 'O sole mio', artist: 'Traditional', duration_seconds: 200, status: 'ready', genre: null };
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [song], error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1 }], error: null })),
  getSetlist: vi.fn(async () => ({
    data: { id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1, songs: [{ id: 'ss-1', setlist_id: 'sl-1', song_id: 'song-1', position: 0, set_number: 1 }] },
    error: null,
  })),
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

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

afterEach(cleanup);

const openSetlist = async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /^setlists/i }));
  fireEvent.click(await screen.findByText('Wedding main set'));
  await screen.findByRole('button', { name: /back to repertoire/i });
};

/** Part U · U1.1: the editor's Export and Delete are in its Options (the last ••• on screen). */
const openEditorOptions = async () => {
  const more = await screen.findAllByRole('button', { name: /^options$/i });
  fireEvent.click(more[more.length - 1]);
  await screen.findByRole('button', { name: /export setlist as pdf/i });
};

describe('SetlistManagerView permissions', () => {
  it('a member reads setlists but cannot create, edit or delete them', async () => {
    band.isAdmin = false;
    await openSetlist();
    // Case 51: Practice setlist is for everyone; Edit is not there.
    expect(await screen.findByRole('button', { name: 'Practice setlist' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    await openEditorOptions();
    expect(screen.queryByRole('button', { name: /new setlist/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete setlist/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /save setlist/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^add songs$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /remove song/i })).toBeNull();
    expect(screen.getAllByText('O sole mio').length).toBeGreaterThan(0);
  });

  it('an admin keeps every action', async () => {
    band.isAdmin = true;
    await openSetlist();
    // Case 51: it reads first, Practice setlist and Edit apart; Edit gives the editor.
    expect(await screen.findByRole('button', { name: 'Practice setlist' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /save setlist/i })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await openEditorOptions();
    await waitFor(() => expect(screen.getByRole('button', { name: /delete setlist/i })).toBeTruthy());
    expect(screen.getByRole('button', { name: /save setlist/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /remove song/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^add songs$/i })).toBeTruthy();
  });
});
