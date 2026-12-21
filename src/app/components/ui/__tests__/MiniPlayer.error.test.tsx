import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import type { PlayerState } from '@/lib/audioPlayer';

// Owner 12-02 (iPad, three panes): "Can't play this Drive file. In Google
// Drive,…" and the rest was cut off: the error sat in a one-line `truncate`.

const LONG = "Google Drive doesn't let apps stream this file. Open it in Drive, or upload the recording (MP3, M4A…) to the song.";
let state: PlayerState = {
  track: { id: 's1', title: 'My First, My Last / Mandolay / Do You Wanna Funk / Unexpected Lovers' },
  status: 'error',
  position: 0,
  duration: 0,
  error: LONG,
  sourceUrl: 'https://drive.google.com/file/d/abcdefghijk/view',
};
vi.mock('@/lib/audioPlayer', () => ({
  usePlayer: () => state,
  seekTo: vi.fn(),
  stopPlayer: vi.fn(),
  rewindPlayer: vi.fn(),
  togglePlay: vi.fn(),
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn() }));
vi.mock('@/lib/lyrics', () => ({ openLyrics: vi.fn(), useLyricsDoc: () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { MiniPlayer } from '../MiniPlayer';

afterEach(cleanup);

describe('MiniPlayer error', () => {
  it('shows the whole sentence, wrapped, never cut to one line', () => {
    render(<MiniPlayer />);
    const msg = screen.getByText(LONG);
    expect(msg.textContent).toBe(LONG);
    expect(msg.className).not.toMatch(/(^|\s)(truncate|line-clamp-1)(\s|$)/);
    // Read out when it appears.
    expect(msg.closest('[role="alert"]')).not.toBeNull();
  });

  it('sits on <body> and on the trailing page of a two-page Duo', () => {
    render(<MiniPlayer />);
    const region = screen.getByRole('region', { name: 'Now playing' });
    expect(region.parentElement).toBe(document.body);
    expect(region.className).toContain('bw-pane-float');
  });

  it('keeps the artist and time on one line while it plays', () => {
    state = { ...state, status: 'playing', error: null, track: { id: 's1', title: 'Paper Boats', artist: 'The Demo Band' }, duration: 200, position: 10 };
    render(<MiniPlayer />);
    expect(screen.getByText('The Demo Band · 0:10 / 3:20').className).toContain('truncate');
  });
});
