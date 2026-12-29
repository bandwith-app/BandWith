import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';

// Android tablet: the Repertoire opens a song beside the list by itself, and that page only opened plays nothing.
// Made-up band (New York).

vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<object>()), useHubShell: () => 'rail' }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<object>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: any) => <div><p>picker for {p.overline}</p></div>,
}));

const songs = [
  { id: 'song-a', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 200, status: 'ready', genre: null, audio_url: 'https://example.com/empire.mp3' },
];
const svc = vi.hoisted(() => ({ createSetlist: vi.fn(), getSetlist: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: songs, error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 1 }], error: null })),
  getSetlist: svc.getSetlist,
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: svc.createSetlist, updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { watchSound } from '@/test/soundWatch';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('the Repertoire only opened, on an Android tablet', () => {
  it('shows a song by itself and plays nothing', async () => {
    localStorage.setItem('bw-song-page-v2', 'on');
    const heard = watchSound();
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByTestId('song-reading', undefined, { timeout: 4000 });
    await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
    expect(heard).toEqual([]);
  });
});
