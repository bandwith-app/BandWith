import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

// CI 11-29 (run 46295631086): "window is not defined" from setLyricsConflict
// in handleClose, after the tests had ended. The "Saved!" timer (1 s, then
// close) outlived the form: unmounted during "Saved!", it still closed the
// form and set its state. Now an unmount clears it: the saved song still
// refreshes the list (once), and nothing closes or sets state afterwards.

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ isAdmin: true }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: null }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/notifications', () => ({ notifySongAdded: vi.fn() }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  createSong: vi.fn(),
  updateSong: vi.fn(async () => ({ data: {}, error: null })),
  saveSongLyricsIfUnchanged: vi.fn(async () => ({ error: null })),
  getSong: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/songFiles', () => ({
  uploadSongFile: vi.fn(), removeSongFiles: vi.fn(async () => {}), isStoredSongFile: () => false,
  classifySongFile: () => 'audio', validateSongFile: () => null, normalizeSongFile: async (f: File) => f,
  SONG_FILE_ACCEPT: '*/*', songFileAccept: () => '*/*', prepareSongFile: vi.fn(), songFileName: () => '', openSongResource: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { AddSongModal } from '../AddSongModal';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const song = { id: 's1', band_id: 'b1', title: 'Hudson Line', artist: 'The Palisades', lyrics: 'Uptown lights', status: 'ready' } as never;

describe('song form: unmounted during "Saved!"', () => {
  it('the close timer dies with the form: no close and no state after it, the list refreshed once', { timeout: 60000 }, async () => {
    // Time still runs (waitFor), and the 1 s timer is ours to step.
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const onClose = vi.fn();
    const onSongAdded = vi.fn();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = render(<AddSongModal isOpen onClose={onClose} onSongAdded={onSongAdded} bandId="b1" song={song} />);
    fireEvent.change(screen.getByDisplayValue('Hudson Line'), { target: { value: 'Hudson Line (live)' } });
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.click(screen.getByRole('button', { name: /save song/i }));
    await waitFor(() => expect(screen.getAllByText('Saved!').length).toBeGreaterThan(0));
    expect(onClose).not.toHaveBeenCalled();

    view.unmount();
    expect(onSongAdded).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(onClose).not.toHaveBeenCalled();
    expect(onSongAdded).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    errors.mockRestore();
  });
});
