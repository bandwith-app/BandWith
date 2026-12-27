import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

// A status with no song in it, on a tablet or a computer, said "No songs in library" of a library full of songs.

const band = vi.hoisted(() => ({ now: { id: 'band-1', name: 'Hudson Line' } }));
vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: band.now, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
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

const kept = vi.hoisted(() => ({ keep: vi.fn(async () => {}), read: vi.fn(async (): Promise<unknown> => null) }));
vi.mock('@/lib/offline/repertoire', async (orig) => ({ ...(await orig<object>()), keepRepertoire: kept.keep, readRepertoire: kept.read }));
vi.mock('@/app/components/songs/QuickAddSong', () => ({ AddSongSheet: () => null }));
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<typeof import('@/app/components/bw/HubLayout')>()), useHubShell: () => 'top' }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';

const song = { id: 'song-a', band_id: 'band-1', title: 'Harbor Song', artist: 'Trad.', duration_seconds: 200, status: 'ready', genre: null };
const find = () => screen.getAllByPlaceholderText(/Search songs/)[0];
beforeEach(() => {
  svc.getSongs.mockResolvedValue({ data: [song], error: null });
  svc.getSetlists.mockResolvedValue({ data: [], error: null });
});
afterEach(cleanup);

describe('the repertoire on a wide window: nothing with this status, or this name', () => {
  it('a status with no song says so, and the way out is the filter’s', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findAllByText('Harbor Song')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /^Learning/ }));
    expect(await screen.findByRole('heading', { name: 'No match for “Learning”' })).toBeTruthy();
    expect(screen.queryByText('No songs in library')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
    expect((await screen.findAllByText('Harbor Song')).length).toBeGreaterThan(0);
  });

  it('a space after the title still finds it; typed under a status, both ways out are there', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findAllByText('Harbor Song');
    fireEvent.change(find(), { target: { value: 'harbor song ' } });
    expect(screen.queryByText(/^No match/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Learning/ }));
    expect(await screen.findByRole('heading', { name: 'No match for “harbor song”' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
    expect(screen.queryByText(/^No match/)).toBeNull();
    fireEvent.change(find(), { target: { value: 'zzz' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Clear' }));
    expect(find()).toHaveValue('');
  });
});
