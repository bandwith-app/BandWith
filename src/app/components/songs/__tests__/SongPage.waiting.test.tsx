import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// A member sent a suggestion: the song says that it waits, and it is one tap away.
const srv = vi.hoisted(() => ({ list: vi.fn(async (..._: unknown[]): Promise<{ data: { id: string }[] | null; error: Error | null }> => ({ data: [], error: null })) }));
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: false });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<typeof import('@/lib/services/personalLayer')>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })) }));
vi.mock('@/lib/services/songSuggestions', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songSuggestions')>()), listSongSuggestions: srv.list }));

import { SongPage, type SongPageProps } from '../SongPage';
import { closeSongSuggestions, notifySuggestionsChanged, songSuggestionsOpen, useSongSuggestionsScreen } from '@/lib/services/songSuggestions';
import type { Song } from '@/lib/services/songs';

const song = { id: 'song-1', band_id: 'band-1', title: 'Harbor Lights', artist: 'Nora Whitfield', status: 'ready', key: 'G', bpm: 88, lyrics: '# Verse 1\n[G]Lights on the harbor' } as unknown as Song;
let asked: ReturnType<typeof useSongSuggestionsScreen> = null;
const Asked = () => ((asked = useSongSuggestionsScreen()), null);
const show = (over: Partial<SongPageProps> = {}) =>
  render(
    <>
      <Asked />
      <SongPage {...({ song, isAdmin: false, pane: false, onClose: vi.fn(), onPlay: vi.fn(), onOpenChart: vi.fn(), onSuggestChange: vi.fn(), onSetStatus: vi.fn(), onDelete: vi.fn(), onOpenExternal: vi.fn(), ...over } as unknown as SongPageProps)} />
    </>,
  );

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-page-v2', 'on');
  srv.list.mockReset().mockResolvedValue({ data: [], error: null });
});
afterEach(() => {
  cleanup();
  closeSongSuggestions();
});

it('sent: the line comes by itself, opens that one, and goes with the admin’s answer', async () => {
  show();
  await act(async () => {});
  expect(srv.list).toHaveBeenLastCalledWith('band-1', { status: 'pending', createdBy: 'me', songId: 'song-1' });
  expect(screen.queryByText('Your suggestion is waiting')).toBeNull();
  srv.list.mockResolvedValue({ data: [{ id: 'g1' }], error: null });
  act(() => notifySuggestionsChanged());
  const row = (await screen.findByText('Your suggestion is waiting')).closest('button')!;
  expect(row.textContent).toContain('The admins haven’t answered yet');
  fireEvent.click(row);
  expect(asked).toEqual({ bandId: 'band-1', suggestionId: 'g1' });
  srv.list.mockResolvedValue({ data: [], error: null });
  act(() => notifySuggestionsChanged());
  await waitFor(() => expect(screen.queryByText('Your suggestion is waiting')).toBeNull());
});

it('two of them: how many, and the list', async () => {
  srv.list.mockResolvedValue({ data: [{ id: 'g2' }, { id: 'g1' }], error: null });
  show();
  fireEvent.click((await screen.findByText('Your 2 suggestions are waiting')).closest('button')!);
  expect(asked).toEqual({ bandId: 'band-1' });
});

it('the signal goes: what was read stays', async () => {
  srv.list.mockResolvedValue({ data: [{ id: 'g1' }], error: null });
  show();
  await screen.findByText('Your suggestion is waiting');
  srv.list.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
  await act(async () => notifySuggestionsChanged());
  expect(screen.getByText('Your suggestion is waiting')).toBeTruthy();
});

it('an admin has nothing waiting on the song', async () => {
  show({ isAdmin: true });
  await act(async () => {});
  expect(srv.list).not.toHaveBeenCalled();
  expect(songSuggestionsOpen()).toBe(false);
});
