import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

// First-time clarity (owner 12-15): step 2 of the song form was crowded with
// Live and sync settings. They fold into "Advanced", closed by default, open
// on a song that already has them. Made-up songs (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ isAdmin: true }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: null }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/notifications', () => ({ notifySongAdded: vi.fn() }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: vi.fn() }));
const svc = vi.hoisted(() => ({
  updateSong: vi.fn(async (..._a: unknown[]) => ({ data: {}, error: null })),
  saveLyrics: vi.fn(async (..._a: unknown[]): Promise<{ error: null; conflict?: string | null }> => ({ error: null })),
  getSong: vi.fn(async (..._a: unknown[]): Promise<{ data: unknown; error: null }> => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/songs', () => ({
  createSong: vi.fn(), updateSong: svc.updateSong, saveSongLyricsIfUnchanged: svc.saveLyrics, getSong: svc.getSong,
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

afterEach(cleanup);

const plain = { id: 's1', band_id: 'b1', title: 'Hudson Medley', artist: 'Hudson Line', lyrics: 'Short', status: 'ready' } as never;
const live = { ...(plain as object), id: 's2', title: 'Brooklyn Lights', time_signature: '6/8', count_in_bars: 2 } as never;

describe('song form: Live and sync settings fold into Advanced', () => {
  it('closed by default; one tap shows them, another hides them', async () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" song={plain} />);
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    const toggle = await screen.findByRole('button', { name: /advanced/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Time signature')).toBeNull();
    expect(screen.getAllByText('Genre').length).toBeGreaterThan(0);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Time signature')).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.queryByText('Time signature')).toBeNull();
  });

  it('a song with Live settings opens it', async () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" song={live} />);
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    const toggle = await screen.findByRole('button', { name: /advanced/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Time signature')).toBeTruthy();
  });
});
