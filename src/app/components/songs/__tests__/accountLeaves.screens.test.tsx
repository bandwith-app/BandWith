import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';

// Audit Dec 22, H1, on the screens themselves: A's session ends by itself and B signs in
// on the same device. What A had open, and typed, is not there. Made-up songs (New York).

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
import { MapsChooserHost, openMaps } from '@/app/components/ui/MapsLink';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const putChordOn = async (word: string, chord: string) => {
  fireEvent.click(await screen.findByRole('button', { name: word }));
  fireEvent.change(screen.getByLabelText('New chord'), { target: { value: chord } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
};
const toB = () => act(() => { setDeviceAccount(null); setDeviceAccount('B'); });

beforeEach(() => {
  __resetDeviceAccount();
  setDeviceAccount('A');
  server.songs = { s1: { title: 'Paper Boats', lyrics: 'Down the river' } };
});
afterEach(() => { act(() => closeChordEditor()); cleanup(); __resetDeviceAccount(); });

describe('the next person on this device', () => {
  it('the chord editor is closed, without a question about A’s changes; opened again it has the saved song', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    await putChordOn('river', 'Am');
    await screen.findByRole('button', { name: 'river, chord Am' });
    toB();
    await waitFor(() => expect(screen.queryByText('Paper Boats')).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => openChordEditor('s1'));
    await screen.findByRole('button', { name: 'river' });
    expect(screen.queryByRole('button', { name: 'river, chord Am' })).toBeNull();
  });

  it('the maps chooser is closed, with the address it was asked for', async () => {
    render(<MapsChooserHost />);
    act(() => openMaps('142 Kent Ave, Brooklyn'));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    toB();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.textContent).not.toContain('Kent Ave');
  });
});
