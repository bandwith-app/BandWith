import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

// U2.5 · Undo instead of "Are you sure?" for songs and setlists: the row
// leaves at once, the real delete waits 10 s (or the screen closing), Undo
// or a failed delete puts it back.
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

const svc = vi.hoisted(() => ({
  deleteSong: vi.fn(async (_id: string) => ({ error: null as Error | null })),
  deleteSetlist: vi.fn(async (_id: string) => ({ error: null as Error | null })),
}));
const song = { id: 'song-1', band_id: 'band-1', title: 'Paper Boats', artist: 'The Harbor Lights', duration_seconds: 200, status: 'ready', genre: null };
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [song], error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1 }], error: null })),
  getSetlist: vi.fn(async () => ({
    data: { id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1, songs: [{ id: 'ss-1', setlist_id: 'sl-1', song_id: 'song-1', position: 0, set_number: 1 }] },
    error: null,
  })),
  createSong: vi.fn(), deleteSong: svc.deleteSong, updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: svc.deleteSetlist,
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { flushDeletes, pendingDeletes, resetDeferredDeletes, undoDelete } from '@/lib/deferredDelete';

beforeEach(() => {
  resetDeferredDeletes();
  svc.deleteSong.mockClear();
  svc.deleteSetlist.mockClear();
});
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
});

const songRow = () => screen.queryByRole('button', { name: 'Actions for Paper Boats' });

const deleteTheSong = async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Paper Boats' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /^Delete$/ }).catch(() => screen.findByRole('button', { name: /^Delete$/ })));
};

describe('SetlistManagerView · Undo instead of confirm (U2.5)', () => {
  it('a song leaves the list at once, with no "Delete?" question and no delete yet', async () => {
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    expect(screen.queryByRole('dialog', { name: /Delete Paper Boats/ })).toBeNull();
    expect(pendingDeletes().map((p) => [p.key, p.label])).toEqual([['song:song-1', 'Paper Boats']]);
    expect(svc.deleteSong).not.toHaveBeenCalled();
  });

  it('Undo puts the song back and nothing is deleted', async () => {
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    act(() => {
      undoDelete('song:song-1');
    });
    expect(songRow()).not.toBeNull();
    await act(() => flushDeletes());
    expect(svc.deleteSong).not.toHaveBeenCalled();
  });

  it('closing the screen runs the delete now', async () => {
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    cleanup();
    await waitFor(() => expect(svc.deleteSong).toHaveBeenCalledWith('song-1'));
  });

  it('a delete that fails brings the song back', async () => {
    svc.deleteSong.mockResolvedValueOnce({ error: new Error('Failed to fetch') });
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    await act(() => flushDeletes());
    await waitFor(() => expect(songRow()).not.toBeNull());
  });

  it('a setlist: Delete setlist closes the editor, leaves the list, Undo brings it back', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Wedding main set'));
    await screen.findByRole('button', { name: /back to repertoire/i });
    const more = await screen.findAllByRole('button', { name: /^options$/i });
    fireEvent.click(more[more.length - 1]);
    fireEvent.click(await screen.findByRole('button', { name: /delete setlist/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /back to repertoire/i })).toBeNull());
    expect(screen.queryByText('Wedding main set')).toBeNull();
    expect(screen.queryByRole('dialog', { name: /Delete Wedding main set/ })).toBeNull();
    expect(pendingDeletes().map((p) => [p.key, p.label])).toEqual([['setlist:sl-1', 'Wedding main set']]);
    act(() => {
      undoDelete('setlist:sl-1');
    });
    expect(screen.getByText('Wedding main set')).toBeTruthy();
    expect(svc.deleteSetlist).not.toHaveBeenCalled();
  });
});
