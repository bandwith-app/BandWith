/** The new song page has the player in it: the mini player is never there twice, and leads back to the page. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const track = { id: 's1', title: 'Paper Boats', lyrics: 'Lanterns in the rain', bandId: 'band-2' };
vi.mock('@/lib/audioPlayer', () => ({
  usePlayer: () => ({ track, status: 'playing', position: 0, duration: 200, error: null, sourceUrl: null }),
  seekTo: vi.fn(),
  stopPlayer: vi.fn(),
  rewindPlayer: vi.fn(),
  togglePlay: vi.fn(),
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn() }));
const from = vi.hoisted(() => ({ songs: true, side: null as 'lead' | null, openLyrics: vi.fn(), openSongAt: vi.fn() }));
vi.mock('@/lib/musicPlace', () => ({ usePlayerSide: () => from.side, usePlayerFromSongs: () => from.songs }));
vi.mock('@/lib/lyrics', () => ({ openLyrics: from.openLyrics, useLyricsDoc: () => null }));
vi.mock('@/lib/songEdit', () => ({ openSongAt: from.openSongAt }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'band-1' } }) }));
vi.mock('@/lib/songPageV2', () => ({ useSongPageV2: () => true }));
// Gone is gone: its way out is not what is looked at here.
vi.mock('motion/react', async (original) => ({ ...(await original<typeof import('motion/react')>()), AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import { MiniPlayer } from '../MiniPlayer';
import { useSayOnScreen } from '@/lib/songPage/onScreen';

const Page: React.FC<{ id: string; as?: 'page' | 'editor' }> = ({ id, as = 'page' }) => {
  useSayOnScreen(id, as);
  return null;
};
const shown = () => !!document.querySelector('.bw-mini-player');
beforeEach(() => {
  from.songs = true;
  from.side = null;
  from.openLyrics.mockClear();
  from.openSongAt.mockClear();
});
afterEach(cleanup);

describe('the mini player and the song’s own page', () => {
  it('not over the page of the song it plays; over another song’s, and over this one’s editor', () => {
    const { rerender } = render(<><MiniPlayer /><Page id="s1" /></>);
    expect(shown()).toBe(false);
    rerender(<><MiniPlayer /><Page id="s2" /></>);
    expect(shown()).toBe(true);
    rerender(<><MiniPlayer /><Page id="s1" as="editor" /></>);
    expect(shown()).toBe(true);
    // Its words are under the editor already: nothing to open.
    expect(screen.queryByRole('button', { name: 'Open the song' })).toBeNull();
  });

  it('two columns, a gig over its page: the music goes on, so the player is there, with the way back to the song', () => {
    from.side = 'lead';
    render(<><MiniPlayer /><Page id="s1" /></>);
    expect(shown()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Open the song' }));
    expect(from.openSongAt).toHaveBeenCalledWith({ id: 's1', bandId: 'band-2', page: true });
  });

  it('its book opens the page, never the reader, with the song’s own band', () => {
    render(<MiniPlayer />);
    fireEvent.click(screen.getByRole('button', { name: 'Open the song' }));
    expect(from.openSongAt).toHaveBeenCalledWith({ id: 's1', bandId: 'band-2', page: true });
    expect(from.openLyrics).not.toHaveBeenCalled();
  });

  it('started somewhere else (a gig, an event): the reader, as today', () => {
    from.songs = false;
    render(<MiniPlayer />);
    fireEvent.click(screen.getByRole('button', { name: 'Lyrics' }));
    expect(from.openLyrics).toHaveBeenCalled();
    expect(from.openSongAt).not.toHaveBeenCalled();
  });
});
