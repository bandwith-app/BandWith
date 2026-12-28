import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

/*
 * Feedback 12-20, case 56: the song's links (YouTube, Spotify, the chords
 * link) went to the system or another app, while the big "Open in Spotify"
 * button opened inside the app. Now they all open inside the app, with Close
 * (openLinkInApp: the in-app browser on a phone, a new tab on the web).
 */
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
vi.mock('@/lib/services/lineTimings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/lineTimings')>()),
  loadLineSync: vi.fn(async () => ({ source: null })),
}));
const links = vi.hoisted(() => ({ inApp: vi.fn(async (_url: string) => {}), external: vi.fn(async (_url: string) => {}) }));
vi.mock('@/lib/openLink', () => ({ openLinkInApp: links.inApp, keepsOwnApp: () => false }));
vi.mock('@/lib/nativeFiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/nativeFiles')>()),
  openExternal: links.external,
}));

import { SongPage, type SongPageProps } from '../SongPage';
import type { Song } from '@/lib/services/songs';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

const song = {
  id: 'song-1',
  band_id: 'band-1',
  title: 'Ferry Lights',
  artist: 'Velvet Static',
  status: 'ready',
  priority: 'normal',
  lyrics: '[G]Lights on the [D]water',
  notes: 'Watch the ending\nChords: https://tabs.ultimate-guitar.com/tab/ferry-lights-123',
  audio_url: 'https://example.com/ferry-lights.mp3',
  youtube_url: 'https://www.youtube.com/watch?v=ferry123',
  spotify_id: '4uLU6hMCjMI75M1A2tKUQC',
} as unknown as Song;

const props = (over: Partial<SongPageProps> = {}): SongPageProps => ({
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
  ...over,
});

afterEach(() => {
  cleanup();
  links.inApp.mockClear();
  links.external.mockClear();
});

describe('a song’s links open inside the app (case 56)', () => {
  it.each([
    ['YouTube video', 'https://www.youtube.com/watch?v=ferry123'],
    ['Spotify', 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC'],
    ['Chords link', 'https://tabs.ultimate-guitar.com/tab/ferry-lights-123'],
  ])('%s', (label, url) => {
    render(<SongPage {...props()} />);
    const row = screen.getAllByRole('listitem').find((li) => within(li).queryByText(label))!;
    // On a computer; on a phone or tablet the row says "Opens inside the app".
    expect(row.textContent).toContain('Link · Opens in a new tab');
    fireEvent.click(within(row).getByRole('button', { name: /^Open/ }));
    expect(links.inApp).toHaveBeenCalledWith(url);
    expect(links.external).not.toHaveBeenCalled();
  });
});

describe('a link in the band’s note on today’s song page (walk 6-F12)', () => {
  it('can be tapped, and opens inside the app', async () => {
    localStorage.removeItem('bw-song-page-v2');
    render(<SongPage {...props({ song: { ...song, notes: 'Lights cue: https://example.com/cues' } as Song })} />);
    const note = await screen.findByRole('note', { name: 'Band note' });
    fireEvent.click(within(note).getByRole('link', { name: 'https://example.com/cues' }));
    expect(links.inApp).toHaveBeenCalledWith('https://example.com/cues');
  });
});
