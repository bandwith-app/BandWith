import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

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

import { SongPage, type SongPageProps } from '../SongPage';
import { closeLyrics, openLyrics, useLyricsDoc } from '@/lib/lyrics';
import type { Song } from '@/lib/services/songs';

/**
 * Owner 12-18 (iPad landscape): Practice opened the reader beside the list;
 * tapping another song changed the page under it, the reader stayed on top
 * with the old song, so the tap seemed to do nothing.
 */

const mk = (id: string, title: string) =>
  ({ id, band_id: 'band-1', title, artist: 'Someone', key: 'C', bpm: 100, status: 'ready', priority: 'normal', lyrics: 'One line' }) as unknown as Song;
const ferry = mk('song-1', 'Ferry Lights');
const boats = mk('song-2', 'Paper Boats');

const props = (song: Song | null): SongPageProps => ({
  song,
  isAdmin: true,
  pane: true,
  onClose: vi.fn(),
  onPlay: vi.fn(),
  onOpenChart: vi.fn(),
  onSuggestChange: vi.fn(),
  onSetStatus: vi.fn(),
  onDelete: vi.fn(),
  onOpenExternal: vi.fn(),
});

let doc: ReturnType<typeof useLyricsDoc> = null;
const Probe = () => {
  doc = useLyricsDoc();
  return null;
};

afterEach(() => {
  cleanup();
  act(() => closeLyrics());
});

describe('SongPage: another song tapped while the reader is open', () => {
  it('closes the reader on the old song, so the tapped song shows', () => {
    const { rerender } = render(
      <>
        <Probe />
        <SongPage {...props(ferry)} />
      </>,
    );
    act(() => openLyrics({ songId: ferry.id, title: ferry.title, lyrics: 'One line' }));
    expect(doc?.songId).toBe(ferry.id);
    rerender(
      <>
        <Probe />
        <SongPage {...props(boats)} />
      </>,
    );
    expect(doc).toBeNull();
    expect(screen.getAllByTestId('song-page').some((p) => p.getAttribute('aria-label') === 'Paper Boats')).toBe(true);
  });

  it('keeps the reader when the same song re-renders (a section saved) or the page closes', () => {
    const { rerender } = render(
      <>
        <Probe />
        <SongPage {...props(ferry)} />
      </>,
    );
    act(() => openLyrics({ songId: ferry.id, title: ferry.title, lyrics: 'One line' }));
    rerender(
      <>
        <Probe />
        <SongPage {...props({ ...ferry, bpm: 104 } as Song)} />
      </>,
    );
    expect(doc?.songId).toBe(ferry.id);
    rerender(
      <>
        <Probe />
        <SongPage {...props(null)} />
      </>,
    );
    expect(doc?.songId).toBe(ferry.id);
  });
});
