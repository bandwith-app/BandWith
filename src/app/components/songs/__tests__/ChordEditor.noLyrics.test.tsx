import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';

// Song editor (12-15): a song with no lyrics told the admin to "add them in
// Edit song", a form hidden under Options. Now one button opens the song's
// Lyrics & chords sheet. Made-up song (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', members: [] } }) }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/services/vocalParts', () => ({
  fetchSongVocalParts: vi.fn(async () => ({})),
  fetchSetlistVocalParts: vi.fn(async () => ({})),
  saveSongVocalParts: vi.fn(async () => ({ error: null })),
  saveSetlistVocalParts: vi.fn(async () => ({ error: null })),
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: vi.fn() }));

// The server: two songs. A read of a song in `held` waits until released.
const server = vi.hoisted(() => ({
  songs: {} as Record<string, { title: string; lyrics: string | null }>,
  held: {} as Record<string, Promise<void> | undefined>,
}));
vi.mock('@/lib/supabase', () => ({
  getSafeUser: async () => ({ data: { user: { id: 'u1' } } }),
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_col: string, id: string) => ({
          single: async () => {
            // Held: the answer waits here until the test releases it.
            const gate = server.held[id];
            if (gate !== undefined) await gate;
            const s = server.songs[id];
            return { data: { id, band_id: 'b1', title: s.title, key: 'C', lyrics: s.lyrics, chord_chart: null }, error: null };
          },
        }),
      }),
    }),
    rpc: async (fn: string, args: { p_song_id: string; p_lyrics: string; p_expected: string | null }) => {
      if (fn !== 'bw_save_song_lyrics') return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
      const s = server.songs[args.p_song_id];
      if (s.lyrics !== args.p_expected) return { data: { saved: false, lyrics: s.lyrics }, error: null };
      s.lyrics = args.p_lyrics;
      return { data: { saved: true, lyrics: args.p_lyrics }, error: null };
    },
  },
}));

import { ChordEditor, openChordEditor, closeChordEditor } from '../ChordEditor';
import { OPEN_SONG_SECTION } from '@/lib/songEdit';

afterEach(() => {
  act(() => closeChordEditor());
  cleanup();
});

describe('ChordEditor: a song with no lyrics', () => {
  it('opens the song page’s editor on the lyrics, and closes', async () => {
    server.songs = { s1: { title: 'Queens Bridge', lyrics: null } };
    const asked = vi.fn();
    // The page answers the lyrics step only (its editor); Chords stays here (no page behind).
    const on = (e: Event) => {
      if ((e as CustomEvent<{ step?: string }>).detail?.step !== 'lyrics') return;
      asked((e as CustomEvent).detail);
      e.preventDefault();
    };
    window.addEventListener(OPEN_SONG_SECTION, on);
    try {
      render(<ChordEditor />);
      act(() => openChordEditor('s1'));
      fireEvent.click(await screen.findByRole('button', { name: 'Add the lyrics' }, { timeout: 5000 }));
      expect(asked).toHaveBeenCalledWith({ id: 's1', step: 'lyrics' });
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Add the lyrics' })).toBeNull(), { timeout: 5000 });
    } finally {
      window.removeEventListener(OPEN_SONG_SECTION, on);
    }
  });

  it('no song page open: says where the lyrics go, never "Edit song"', async () => {
    server.songs = { s2: { title: 'Astoria Park', lyrics: null } };
    render(<ChordEditor />);
    act(() => openChordEditor('s2'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add the lyrics' }));
    expect(screen.getByText('Add them on the song’s page, in its Editor, then come back for the chords.')).toBeTruthy();
    expect(screen.queryByText(/Edit song/)).toBeNull();
  });
});
