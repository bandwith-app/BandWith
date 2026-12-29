/**
 * Practice with the song's recording replaced since it was loaded (Codex
 * 12-18 #3): the mini player still has the old file of this song, so Practice
 * plays the new one (the reader follows the song's recording, not an old take).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
vi.mock('@/lib/services/songs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/songs')>()),
  getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })),
}));
vi.mock('@/lib/lyrics', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/lyrics')>()), openLyrics: vi.fn() }));
const loaded = vi.hoisted(() => ({ ref: 'https://example.com/old-take.mp3', status: 'playing' as string }));
vi.mock('@/lib/audioPlayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/audioPlayer')>()),
  usePlayer: () => ({ track: { id: 'song-1', title: 'Superstition' }, ref: loaded.ref, status: loaded.status, position: 30, duration: 200, error: null, sourceUrl: null }),
}));

import { playsFromSong } from '@/lib/track/live';
import { SongPage, type SongPageProps } from '../SongPage';
import type { Song } from '@/lib/services/songs';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

const song = { id: 'song-1', band_id: 'band-1', title: 'Superstition', bpm: 100, status: 'ready', priority: 'normal', lyrics: 'Down to Canal Street', audio_url: 'https://example.com/new-take.mp3' } as unknown as Song;
const props = (): SongPageProps => ({
  song,
  isAdmin: true,
  pane: false,
  onClose: vi.fn(),
  onPlay: vi.fn(),
  onOpenChart: vi.fn(),
  onEdit: vi.fn(),
  onSuggestChange: vi.fn(),
  onSetStatus: vi.fn(),
  onDelete: vi.fn(),
  onOpenExternal: vi.fn(),
});

afterEach(cleanup);

describe('Practice and the recording in the mini player', () => {
  it('its recording failed to load: Play the recording loads it again (the player has nothing left to play)', () => {
    loaded.ref = 'https://example.com/new-take.mp3';
    loaded.status = 'error';
    const p = props();
    render(<SongPage {...p} />);
    // Block 3: the recording is a row of the page's Files, with its own Play.
    fireEvent.click(within(screen.getByRole('list', { name: 'Files' })).getByRole('button', { name: /^Play · / }));
    // With the key the setlist plays it in (none here); a recording with nothing set in Track is the file as it is.
    expect(p.onPlay).toHaveBeenCalledWith(song, undefined);
    expect(playsFromSong(song.audio_url!, song, undefined, false)).toBeNull();
    loaded.status = 'playing';
  });

  it('another file of this song is playing: Practice plays the song’s recording', () => {
    loaded.ref = 'https://example.com/old-take.mp3';
    const p = props();
    render(<SongPage {...p} />);
    fireEvent.click(screen.getByRole('button', { name: /^Practice/ }));
    // With the key the setlist plays it in (none here); a recording with nothing set in Track is the file as it is.
    expect(p.onPlay).toHaveBeenCalledWith(song, undefined);
    expect(playsFromSong(song.audio_url!, song, undefined, false)).toBeNull();
  });

  it('its own recording is playing: Practice leaves it where it is', () => {
    loaded.ref = 'https://example.com/new-take.mp3';
    const p = props();
    render(<SongPage {...p} />);
    fireEvent.click(screen.getByRole('button', { name: /^Practice/ }));
    expect(p.onPlay).not.toHaveBeenCalled();
  });
});
