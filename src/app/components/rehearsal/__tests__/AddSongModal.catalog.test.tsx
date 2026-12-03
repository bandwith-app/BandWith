import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

// P5 (28 Nov): the built-in list suggests songs while the title or artist is
// typed; a pick fills artist, genre and duration, and the song is saved as
// 'catalog'. Nothing is saved until Save.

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
const created = vi.hoisted(() => ({ createSong: vi.fn(async (row: Record<string, unknown>) => ({ data: { id: 'new', ...row }, error: null })) }));
vi.mock('@/lib/services/songs', () => ({
  createSong: created.createSong, updateSong: svc.updateSong, saveSongLyricsIfUnchanged: svc.saveLyrics, getSong: svc.getSong,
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

beforeEach(() => created.createSong.mockClear());
afterEach(cleanup);

const titleField = () => screen.getByLabelText(/song title/i) as HTMLInputElement;
const artistField = () => screen.getByLabelText(/original artist/i) as HTMLInputElement;
const saveAll = async () => {
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  fireEvent.click(await screen.findByRole('button', { name: /^add song$/i }));
  await waitFor(() => expect(created.createSong).toHaveBeenCalled());
  return created.createSong.mock.calls[0][0] as Record<string, unknown>;
};

describe('song form: the built-in list as suggestions', () => {
  it('typing a title suggests songs; a pick fills artist, genre, duration and saves as catalog', { timeout: 60000 }, async () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    fireEvent.change(titleField(), { target: { value: 'supersti' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Superstition by Stevie Wonder' }));
    expect(titleField().value).toBe('Superstition');
    expect(artistField().value).toBe('Stevie Wonder');
    expect(screen.queryByTestId('catalog-suggestions')).toBeNull();
    expect(created.createSong).not.toHaveBeenCalled();
    const row = await saveAll();
    expect(row).toMatchObject({ title: 'Superstition', artist: 'Stevie Wonder', genre: 'Funk', duration_seconds: 266, source: 'catalog', band_id: 'b1' });
  });

  it('typing an artist suggests their songs', { timeout: 60000 }, async () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    fireEvent.change(artistField(), { target: { value: 'amy wine' } });
    const list = await screen.findByTestId('catalog-suggestions');
    expect(list.textContent).toMatch(/Winehouse/);
  });

  it('a song typed in is saved as manual', { timeout: 60000 }, async () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    fireEvent.change(titleField(), { target: { value: 'Hudson River Blues' } });
    fireEvent.change(artistField(), { target: { value: 'Velvet Static' } });
    const row = await saveAll();
    expect(row).toMatchObject({ title: 'Hudson River Blues', source: 'manual' });
  });

  it("a pick changed afterwards is the user's own song: manual", { timeout: 60000 }, async () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    fireEvent.change(titleField(), { target: { value: 'supersti' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Superstition by Stevie Wonder' }));
    fireEvent.change(titleField(), { target: { value: 'Superstition (Brooklyn version)' } });
    const row = await saveAll();
    expect(row).toMatchObject({ title: 'Superstition (Brooklyn version)', source: 'manual' });
  });
});
