/**
 * Repertoire 2.0, block 5: a setlist's songs open on the song page, in their place; one asked for from
 * a gig, Home or To practice opens at once and its Back goes there. With the flag off, as before.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const online = vi.hoisted(() => ({ is: true }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, bands: [{ id: 'band-1', name: 'Velvet Static' }], isAdmin: true });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn(), light: vi.fn() } }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<typeof import('@/lib/services/personalLayer')>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/practiceTiming', () => ({ loadPracticeTiming: vi.fn(async () => null) }));
vi.mock('@/lib/offline/networkStatus', async (orig) => ({ ...(await orig<object>()), getIsNetworkOnline: () => online.is }));

const song = (id: string, title: string) => ({ id, band_id: 'band-1', title, artist: 'Hudson Line', key: 'G', bpm: 100, duration_seconds: 200, status: 'ready', genre: null, lyrics: `## Verse\n[G]${title} words` });
const songs = [song('s1', 'Superstition'), song('s2', 'Ferry Lights'), song('s3', 'Valerie')];
const saveSetlistKey = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/setlistKeys', () => ({ saveSetlistKey }));
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlist: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: svc.getSongs,
  getSetlist: svc.getSetlist,
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 3 }], error: null })),
  getSongUsage: vi.fn(async () => null),
  getBandGenres: vi.fn(async () => ({ data: [], error: null })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(), createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { openSongAt, takeSongTarget } from '@/lib/songEdit';
import { __resetPracticeSession, practiceSession } from '@/lib/practiceSession';
import { currentLyricsDoc } from '@/lib/lyrics';

vi.setConfig({ testTimeout: 20_000 });
beforeEach(() => {
  online.is = true;
  saveSetlistKey.mockReset().mockResolvedValue({ error: null });
  localStorage.setItem('bw-song-page-v2', 'on');
  svc.getSongs.mockResolvedValue({ data: songs, error: null });
  svc.getSetlist.mockResolvedValue({
    data: { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', songs: ['s2', 's1', 's3'].map((id, i) => ({ id: `ss-${i}`, setlist_id: 'sl-1', song_id: id, position: i, set_number: 1, key: null, song: songs.find((s) => s.id === id) })) },
    error: null,
  });
});
afterEach(() => {
  cleanup();
  takeSongTarget();
  __resetPracticeSession();
  localStorage.clear();
});

const openSet = async (soonSetlists?: string[]) => {
  render(<SetlistManagerView onClose={() => {}} soonSetlists={soonSetlists} />);
  fireEvent.click(await screen.findByRole('button', { name: /^setlists/i }));
  fireEvent.click(await screen.findByText('Rooftop set'));
  await screen.findAllByText(/^3 songs/);
};
const page = () => screen.findByTestId('song-reading');

describe('from the setlist', () => {
  it('a song tapped opens in its place, stopped; Next goes on; Back is the setlist', async () => {
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: /^\d+\s*Superstition/ }));
    expect((await page()).textContent).toContain('2 of 3 · Rooftop set');
    expect((await page()).querySelector('[data-song-count], [data-song-soon]')).toBeNull();
    fireEvent.click(within(await page()).getByRole('button', { name: /^Next\s*Valerie/ }));
    await waitFor(async () => expect((await page()).textContent).toContain('3 of 3 · Rooftop set'));
    expect(currentLyricsDoc()).toBeNull();
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
    await waitFor(async () => expect((await page()).textContent).toContain('2 of 3 · Rooftop set'));
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    await waitFor(() => expect(screen.queryByTestId('song-reading')).toBeNull());
    expect(practiceSession()).toBeNull();
    expect(screen.getAllByText(/^3 songs/).length).toBeGreaterThan(0);
  });

  it('its audio on this device: a line under the songs; over them when they are played in the next days', async () => {
    svc.getSongs.mockResolvedValue({ data: songs.map((s) => (s.id === 's2' ? { ...s, audio_url: 'band-1/ferry.mp3' } : s)), error: null });
    const under = async () => {
      const audio = await screen.findByRole('group', { name: 'Audio on this device' });
      return !!(screen.getByRole('button', { name: /^\d+\s*Superstition/ }).compareDocumentPosition(audio) & Node.DOCUMENT_POSITION_FOLLOWING);
    };
    await openSet();
    expect(await under()).toBe(true);
    cleanup();
    await openSet(['sl-1']);
    expect(await under()).toBe(false);
  });

  it('Play setlist: its first song starts', async () => {
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: 'Play setlist' }));
    expect((await page()).textContent).toContain('1 of 3 · Rooftop set');
    await waitFor(async () => expect((await page()).querySelector('[data-song-count]')).toBeTruthy());
  });

  it('editing it, a tap on a song opens nothing', async () => {
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('button', { name: /^0?2?\s*Superstition/ })).toBeNull();
  });

  it('flag off: as before', async () => {
    localStorage.setItem('bw-song-page-v2', 'off');
    await openSet();
    expect(screen.queryByRole('button', { name: /Superstition/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Practice setlist' })).toBeTruthy();
  });
});

describe('a key only for this setlist', () => {
  const keyButton = () => screen.getByRole('button', { name: /^Key in this setlist: .*Superstition$/ });
  const up = () => fireEvent.click(within(screen.getByRole('dialog', { name: 'Key in this setlist' })).getByRole('button', { name: 'Transpose up a semitone' }));

  it('from the list: at once, written once the finger stops, there on its page; back to the song’s own keeps nothing', async () => {
    await openSet();
    fireEvent.click(keyButton());
    const sheet = screen.getByRole('dialog', { name: 'Key in this setlist' });
    expect(sheet.textContent).toContain('For the whole band, only in Rooftop set. The song stays in G.');
    up();
    up();
    expect(keyButton().getAttribute('aria-label')).toContain('A, 2 semitones up from G');
    expect(saveSetlistKey).not.toHaveBeenCalled();
    await waitFor(() => expect(saveSetlistKey).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(saveSetlistKey).toHaveBeenCalledWith('ss-1', 'A');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Back to G' }));
    await waitFor(() => expect(saveSetlistKey).toHaveBeenLastCalledWith('ss-1', null), { timeout: 3000 });
    up();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: /Superstition.*Hudson Line/ }));
    expect((await page()).querySelector('[data-song-head] [data-moved="1"]')).toBeTruthy();
  });

  it('not written: it goes back, and says so', async () => {
    saveSetlistKey.mockResolvedValue({ error: new Error('nope') });
    await openSet();
    fireEvent.click(keyButton());
    up();
    expect(keyButton().getAttribute('aria-label')).toContain('1 semitone up');
    await waitFor(() => expect(keyButton().getAttribute('aria-label')).toBe('Key in this setlist: G, Superstition'), { timeout: 3000 });
  });
});

describe('from somewhere else', () => {
  it('a gig’s song: in the gig’s setlist; Back is the gig', async () => {
    const back = vi.fn();
    openSongAt({ id: 's1', page: true, setlistId: 'sl-1', back });
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(async () => expect((await page()).textContent).toContain('2 of 3 · Rooftop set'));
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('the setlist can’t be read, or the song isn’t in it any more: the song alone', async () => {
    svc.getSetlist.mockResolvedValue({ data: null, error: new Error('nope') });
    openSongAt({ id: 's1', page: true, setlistId: 'sl-1', back: vi.fn() });
    render(<SetlistManagerView onClose={() => {}} />);
    const p = await page();
    expect(within(p).getByRole('heading', { name: 'Superstition' })).toBeTruthy();
    expect(p.textContent).not.toContain(' of 3');
  });

  it('To practice: its page at once, saying it loads, never the list; then the song; Back once', async () => {
    let answer!: (v: unknown) => void;
    svc.getSongs.mockReturnValue(new Promise((r) => (answer = r)));
    const back = vi.fn();
    openSongAt({ id: 's3', page: true, title: 'Valerie', back });
    render(<SetlistManagerView onClose={() => {}} />);
    const dialog = await screen.findByRole('dialog', { name: 'Valerie' });
    expect(within(dialog).getByRole('status').textContent).toContain('Loading');
    await act(async () => answer({ data: songs, error: null }));
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('not in the band any more: it says so, with the way back', async () => {
    const back = vi.fn();
    openSongAt({ id: 'gone', page: true, title: 'Lantern Street', back });
    render(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('isn’t in the band’s repertoire any more');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Lantern Street' })).getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalledTimes(1);
  });
});
