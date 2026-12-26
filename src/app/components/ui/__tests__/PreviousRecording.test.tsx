import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PlayerState } from '@/lib/audioPlayer';

// A recording the band replaced, whose new one doesn't come: the previous one plays, and the person knows.
const m = vi.hoisted(() => ({ player: {} as unknown, again: vi.fn(), openSong: vi.fn(), places: undefined as unknown }));
vi.mock('@/lib/audioPlayer', () => ({ usePlayer: () => m.player, retryPlayer: m.again, seekTo: vi.fn(), stopPlayer: vi.fn(), rewindPlayer: vi.fn(), togglePlay: vi.fn() }));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn() }));
vi.mock('@/lib/lyrics', () => ({ openLyrics: vi.fn(), useLyricsDoc: () => null }));
vi.mock('@/lib/songEdit', () => ({ openSongAt: m.openSong }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => m.places }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { MiniPlayer } from '../MiniPlayer';
import { PracticePlayerBar } from '../PracticePlayer';

const playing: PlayerState = {
  track: { id: 's1', title: 'Harbor Lights', artist: 'Velvet Static', bandId: 'velvet' },
  status: 'playing',
  position: 10,
  duration: 200,
  error: null,
  sourceUrl: null,
};
const show = (over: Partial<PlayerState>) => {
  m.player = { ...playing, ...over };
  cleanup();
  render(<MiniPlayer />);
};
beforeEach(() => {
  m.again.mockClear();
  m.openSong.mockClear();
  m.places = { bands: [{ id: 'velvet', user_role: 'admin' }], selectedBand: { id: 'owls' }, isAdmin: false };
});
afterEach(cleanup);

describe('the previous recording plays', () => {
  it('the mini player says it, and why; nothing when it is the recording itself', () => {
    show({ previous: 'slow' });
    expect(screen.getByRole('status').textContent).toBe('Playing the previous recording. The new one isn’t loading.');
    show({ previous: 'offline' });
    expect(screen.getByRole('status').textContent).toMatch(/The new one isn’t on this device yet\.$/);
    expect(screen.queryByRole('button', { name: 'Change the recording' })).toBeNull();
    show({ previous: null });
    expect(screen.queryByText(/previous recording/)).toBeNull();
  });
  it('a new one that can’t be opened: whoever can edit the song goes to its recording, the others only know', () => {
    show({ previous: 'refused' });
    fireEvent.click(screen.getByRole('button', { name: 'Change the recording' }));
    expect(m.openSong).toHaveBeenCalledWith({ id: 's1', bandId: 'velvet', step: 'recording' });
    // An admin of the open band, a member of the song's.
    m.places = { bands: [{ id: 'velvet', user_role: 'member' }], selectedBand: { id: 'owls' }, isAdmin: true };
    show({ previous: 'refused' });
    expect(screen.getByRole('status').textContent).toMatch(/can’t be opened/);
    expect(screen.queryByRole('button', { name: 'Change the recording' })).toBeNull();
    // On one of My songs' pages: its place is open, and mine.
    m.places = { bands: [], selectedBand: { id: 'velvet' }, isAdmin: true };
    show({ previous: 'refused' });
    expect(screen.getByRole('button', { name: 'Change the recording' })).toBeTruthy();
  });
  it('the reader’s player says it too', () => {
    render(<PracticePlayerBar player={{ ...playing, previous: 'slow' }} />);
    expect(screen.getByRole('status').textContent).toMatch(/^Playing the previous recording/);
  });
});

describe('a link that doesn’t answer', () => {
  const stuck: Partial<PlayerState> = { status: 'error', error: 'The recording isn’t loading. The connection may be too weak.', retry: true, duration: 0 };
  it('Try again is the one thing to do, in the mini player and in the reader', () => {
    show(stuck);
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    cleanup();
    render(<PracticePlayerBar player={{ ...playing, ...stuck }} />);
    expect(screen.getByRole('alert').className).not.toMatch(/(^|\s)truncate(\s|$)/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(m.again).toHaveBeenCalledTimes(2);
  });
});
