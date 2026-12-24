import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';

// Dec 20 feedback, block 3, case 37: placing chords, Save stays on screen
// while a word is picked, and the editor says "Chords saved". Case 34: from a
// reader over the song's page, the page's own editor opens on Chords (one
// layer), not a second editor over it. Made-up song (New York).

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
const server = vi.hoisted(() => ({ lyrics: '' as string | null, key: 'C' as string | null, fail: false }));
vi.mock('@/lib/supabase', () => ({
  getSafeUser: async () => ({ data: { user: { id: 'u1' } } }),
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { id: 's1', band_id: 'b1', title: 'Hudson Line', key: server.key, lyrics: server.lyrics, chord_chart: null }, error: null }),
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
      return { data: { saved: true, lyrics: args.p_lyrics }, error: null };
    },
  },
}));

const reader = vi.hoisted(() => ({ closed: 0 }));
vi.mock('@/lib/lyrics', async (orig) => ({ ...(await orig<object>()), closeLyrics: () => (reader.closed += 1) }));

import { ChordEditor, openChordEditor, closeChordEditor } from '../ChordEditor';
import { OPEN_SONG_SECTION } from '@/lib/songEdit';
import { runGuarded } from '@/lib/unsavedGuard';

beforeEach(() => {
  server.lyrics = '# Verse 1\n[C]Hello again';
  server.key = 'C';
  reader.closed = 0;
});
afterEach(() => {
  act(() => closeChordEditor());
  cleanup();
});

describe('chord editor: a notification while chords are not saved (12-21)', () => {
  it('Keep editing tells whoever asked to move that I stayed', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    await screen.findByRole('button', { name: 'Hello, chord C' }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: 'again' }));
    fireEvent.change(screen.getByLabelText('New chord'), { target: { value: 'G' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const go = vi.fn();
    const stay = vi.fn();
    act(() => runGuarded(go, stay));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(stay).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
  });
});

describe('chord editor: Save always there (case 37)', () => {
  it('a word picked: Save is still on screen; saving says "Chords saved" and stays open', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    await screen.findByRole('button', { name: 'Hello, chord C' }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: 'again' }));
    fireEvent.change(screen.getByLabelText('New chord'), { target: { value: 'G' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    // The picker is open (the word is still picked) and Save is there with it.
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save chords' }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(server.lyrics).toBe('# Verse 1\n[C]Hello [G]again'));
    expect(await screen.findByRole('status')).toHaveTextContent('Chords saved');
    expect(screen.getByRole('dialog', { name: 'Edit chords' })).toBeTruthy();
  });

  it('a save that fails says so right above Save, with Try again', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    await screen.findByRole('button', { name: 'Hello, chord C' }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: 'again' }));
    fireEvent.change(screen.getByLabelText('New chord'), { target: { value: 'G' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    server.fail = true;
    fireEvent.click(screen.getByRole('button', { name: 'Save chords' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not saved. Nothing is lost.');
    server.fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(server.lyrics).toBe('# Verse 1\n[C]Hello [G]again'));
  });
});

describe('chord editor: the song page answers first (case 34)', () => {
  it('with the song page open behind the reader, its editor opens on Chords and the reader closes', async () => {
    const asked = vi.fn();
    const on = (e: Event) => {
      asked((e as CustomEvent).detail);
      e.preventDefault();
    };
    window.addEventListener(OPEN_SONG_SECTION, on);
    try {
      render(<ChordEditor />);
      act(() => openChordEditor('s1'));
      expect(asked).toHaveBeenCalledWith({ id: 's1', step: 'chords' });
      expect(reader.closed).toBe(1);
      expect(screen.queryByRole('dialog', { name: 'Edit chords' })).toBeNull();
    } finally {
      window.removeEventListener(OPEN_SONG_SECTION, on);
    }
  });
});
