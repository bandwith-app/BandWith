import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';

// 346: the database moves a keyless song's score number with the chords; the lists get it with the save,
// so a transpose from there starts from it.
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

// The server: one song row. A plain update overwrites it; the 189 function
// writes only over the lyrics the editor loaded.
const server = vi.hoisted(() => ({ lyrics: '' as string | null, key: 'C' as string | null, fail: false, shift: 0 }));
vi.mock('@/lib/supabase', () => ({
  getSafeUser: async () => ({ data: { user: { id: 'u1' } } }),
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { score_shift: server.shift }, error: null }),
          single: async () => ({ data: { id: 's1', band_id: 'b1', title: 'Hudson Line', score_shift: 0, key: server.key, lyrics: server.lyrics, chord_chart: null }, error: null }),
        }),
      }),
      update: (v: { lyrics: string }) => ({
        eq: async () => {
          server.lyrics = v.lyrics;
          return { error: null };
        },
      }),
    }),
    rpc: async (fn: string, args: { p_lyrics: string; p_expected: string | null }) => {
      if (fn !== 'bw_save_song_lyrics') return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
      if (server.fail) return { data: null, error: { code: '42501', message: 'permission denied' } };
      if (server.lyrics !== args.p_expected) return { data: { saved: false, lyrics: server.lyrics }, error: null };
      server.lyrics = args.p_lyrics;
      server.shift = 2;
      return { data: { saved: true, lyrics: args.p_lyrics }, error: null };
    },
  },
}));

const reader = vi.hoisted(() => ({ closed: 0 }));
vi.mock('@/lib/lyrics', async (orig) => ({ ...(await orig<object>()), closeLyrics: () => (reader.closed += 1) }));

import { ChordEditor, openChordEditor, closeChordEditor } from '../ChordEditor';
import { SONG_SAVED } from '@/lib/songEdit';

beforeEach(() => {
  server.lyrics = '# Verse 1\n[C]Hello again';
  server.key = 'C';
  reader.closed = 0;
});
afterEach(() => {
  act(() => closeChordEditor());
  cleanup();
});

describe('chord editor: the number the database wrote', () => {
  it('goes to the lists with the words', async () => {
    server.key = null;
    server.shift = 0;
    const seen = vi.fn();
    const on = (e: Event) => seen((e as CustomEvent).detail);
    window.addEventListener(SONG_SAVED, on);
    try {
      render(<ChordEditor />);
      act(() => openChordEditor('s1'));
      await screen.findByRole('button', { name: 'Hello, chord C' }, { timeout: 5000 });
      fireEvent.click(screen.getByRole('button', { name: 'again' }));
      fireEvent.change(screen.getByLabelText('New chord'), { target: { value: 'G' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
      fireEvent.click(screen.getByRole('button', { name: 'Save chords' }));
      await waitFor(() => expect(seen).toHaveBeenCalledWith({ id: 's1', lyrics: '# Verse 1\n[C]Hello [G]again', patch: { score_shift: 2 } }));
    } finally {
      window.removeEventListener(SONG_SAVED, on);
    }
  });
});
