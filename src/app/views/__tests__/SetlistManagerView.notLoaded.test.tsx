import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

// Dec 21 (compared with the drawing of 60): a repertoire that couldn't be read said
// "No songs in library" and offered "Add first song", next to the error.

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
// The add sheet's own props: its answer can come late, after a band switch.
const add = vi.hoisted(() => ({ onKept: null as null | ((song: unknown, how: { late: boolean }) => void) }));
vi.mock('@/app/components/songs/QuickAddSong', () => ({
  AddSongSheet: (p: { onKept: (song: unknown, how: { late: boolean }) => void; waiting?: unknown }) => {
    if (!('waiting' in p)) add.onKept = p.onKept;
    return null;
  },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { SONG_SAVED } from '@/lib/songEdit';
import { SUGGESTIONS_CHANGED } from '@/lib/services/songSuggestions';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

const refused = { data: null, error: { code: 'XX000', message: 'boom' } };
const song = { id: 'song-a', band_id: 'band-1', title: 'Harbor Song', artist: 'Trad.', duration_seconds: 200, status: 'ready', genre: null };
afterEach(() => {
  cleanup();
  band.now = { id: 'band-1', name: 'Hudson Line' };
});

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
    fireEvent.click(screen.getByRole('tab', { name: /^setlists/i }));
    expect(screen.getByRole('tab', { name: /^setlists/i }).textContent).not.toMatch(/0/);
    expect(screen.queryByText('No setlists yet')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create first setlist' })).toBeNull();

    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    // Read now: really none.
    expect(await screen.findByText('No setlists yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /^songs/i }));
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('no signal and nothing kept: one quiet line, no alarm, no button; read by itself when it is back', async () => {
    const signal = (on: boolean) => act(async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
      window.dispatchEvent(new Event(on ? 'online' : 'offline'));
    });
    await signal(false);
    const offline = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
    svc.getSongs.mockResolvedValue(offline);
    svc.getSetlists.mockResolvedValue(offline);
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('No signal. Open Repertoire once with signal and it stays on this device.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText('No songs in library')).toBeNull();

    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    await signal(true);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    expect(screen.queryByText(/^No signal/)).toBeNull();
  });

  it('only the songs failed: the setlists are there', async () => {
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue({ data: [{ id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 1 }], error: null });
    render(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your songs and setlists');
    await act(async () => fireEvent.click(screen.getByRole('tab', { name: /^setlists/i })));
    expect(screen.getByText('Rooftop Session')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('only the setlists failed, and fail again on Try again: still not "No setlists yet"', async () => {
    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue(refused);
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    // Nor "1 song · 0 setlists" under the title.
    expect(document.body.textContent).not.toMatch(/0 setlists/);
    fireEvent.click(screen.getByRole('tab', { name: /^setlists/i }));
    const asked = svc.getSetlists.mock.calls.length;
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(svc.getSetlists.mock.calls.length).toBe(asked + 1));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your songs and setlists');
    expect(screen.queryByText('No setlists yet')).toBeNull();
  });

  it('another band whose repertoire fails never shows the first band’s songs', async () => {
    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    const { rerender } = render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue(refused);
    band.now = { id: 'band-2', name: 'Pier Six' };
    rerender(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your songs and setlists');
    expect(screen.queryByText('Harbor Song')).toBeNull();
  });

  it('after that failure, Try again reads the new band', async () => {
    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    const { rerender } = render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue(refused);
    band.now = { id: 'band-2', name: 'Pier Six' };
    rerender(<SetlistManagerView onClose={() => {}} />);
    await screen.findByRole('alert');
    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('there and back between two bands: the copy kept for offline is never written empty', async () => {
    kept.keep.mockClear();
    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    const { rerender } = render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue(refused);
    band.now = { id: 'band-2', name: 'Pier Six' };
    rerender(<SetlistManagerView onClose={() => {}} />);
    await screen.findByRole('alert');
    band.now = { id: 'band-1', name: 'Hudson Line' };
    rerender(<SetlistManagerView onClose={() => {}} />);
    // Back on the first band, whose read fails too: said, not an empty list.
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your songs and setlists');
    expect(screen.queryByText('No songs in library')).toBeNull();
    expect(kept.keep).toHaveBeenCalled();
    for (const [, , copy] of kept.keep.mock.calls as unknown as [string, string, { songs: unknown[] }][]) expect(copy.songs).toHaveLength(1);
  });

  it('a song saved late for the band left behind: this band’s lists stay, with no endless spinner', async () => {
    svc.getSongs.mockImplementation(async (id: string) => ({ data: [id === 'band-1' ? song : { ...song, id: 'song-b', band_id: 'band-2', title: 'Pier Song' }], error: null }));
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    const { rerender } = render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    const late = add.onKept!;
    band.now = { id: 'band-2', name: 'Pier Six' };
    rerender(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Pier Song')).toBeTruthy();
    await act(async () => late(song, { late: true }));
    expect(screen.getByText('Pier Song')).toBeTruthy();
  });

  it('a reread never puts the older kept copy over what was read since', async () => {
    kept.read.mockResolvedValue({ songs: [], setlists: [], savedAt: 1 });
    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue(refused);
    await act(async () => { window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)); });
    // Kept on screen, with a notice that the new read failed.
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your songs and setlists');
    expect(screen.getByText('Harbor Song')).toBeTruthy();
    // And the notice goes once a read works.
    svc.getSongs.mockResolvedValue({ data: [song], error: null });
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    await act(async () => { window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)); });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    kept.read.mockResolvedValue(null);
  });

  it('only the kept copy on screen: an answer that comes late, with a newer read still going or failed, takes its place', async () => {
    kept.read.mockResolvedValue({ songs: [{ ...song, title: 'Old title' }, { ...song, id: 'song-gone', title: 'Taken off' }], setlists: [], savedAt: 1 });
    let answer: (v: unknown) => void = () => {};
    svc.getSongs.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Old title')).toBeTruthy();
    // Changed here meanwhile, and read again: that read fails.
    svc.getSongs.mockResolvedValue(refused);
    svc.getSetlists.mockResolvedValue(refused);
    await act(async () => { window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)); });
    expect(await screen.findByRole('alert')).toBeTruthy();
    await act(async () => answer({ data: [song, { ...song, id: 'song-2', title: 'New tune' }], error: null }));
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    expect(screen.getByText('New tune')).toBeTruthy();
    expect(screen.queryByText('Old title')).toBeNull();
    expect(screen.queryByText('Taken off')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    kept.read.mockResolvedValue(null);
  });

  it('over the copy, a song changed here since stays as it was changed', async () => {
    kept.read.mockResolvedValue({ songs: [song], setlists: [], savedAt: 1 });
    let answer: (v: unknown) => void = () => {};
    svc.getSongs.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    svc.getSetlists.mockResolvedValue({ data: [], error: null });
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    await act(async () => { window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: song.id, patch: { title: 'Harbor Song II' } } })); });
    expect(await screen.findByText('Harbor Song II')).toBeTruthy();
    svc.getSongs.mockImplementation(() => new Promise(() => {}));
    await act(async () => { window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)); });
    await act(async () => answer({ data: [song, { ...song, id: 'song-2', title: 'New tune' }], error: null }));
    expect(await screen.findByText('New tune')).toBeTruthy();
    expect(screen.getByText('Harbor Song II')).toBeTruthy();
    expect(screen.queryByText('Harbor Song')).toBeNull();
    kept.read.mockResolvedValue(null);
  });

  it('a kept copy on screen stays while a reread hangs, never a loader over it', async () => {
    kept.read.mockResolvedValue({ songs: [song], setlists: [], savedAt: 1 });
    const never = () => new Promise(() => {});
    svc.getSongs.mockImplementation(never);
    svc.getSetlists.mockImplementation(never);
    render(<SetlistManagerView onClose={() => {}} />);
    expect(await screen.findByText('Harbor Song')).toBeTruthy();
    await act(async () => { window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)); });
    expect(screen.getByText('Harbor Song')).toBeTruthy();
    kept.read.mockResolvedValue(null);
  });
});
