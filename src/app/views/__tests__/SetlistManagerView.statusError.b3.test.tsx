/**
 * Case 42 on a wide screen: a save that fails is said where you work (above the
 * editor's Save), not a second time over the list; an older error goes away once
 * a change is saved.
 */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => undefined,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
const SONG = { id: 's1', band_id: 'band-1', title: 'Ferry Lights', artist: 'Hudson Line', status: 'ready', genre: null };
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [SONG], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(), createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));
type SetStatus = (song: unknown, status: string, how?: { quiet?: boolean }) => Promise<boolean>;
const page = vi.hoisted(() => ({ set: null as null | SetStatus }));
vi.mock('@/app/components/songs/SongPage', () => ({
  SongPage: (p: { onSetStatus: SetStatus }) => {
    page.set = p.onSetStatus;
    return <div>the song page</div>;
  },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { updateSong } from '@/lib/services/songs';

afterEach(cleanup);
const ERROR = /Could not update the song/;

it('from the editor: said there only; from the menu: over the list, until a change is saved', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByText('Ferry Lights'));
  await screen.findByText('the song page');
  vi.mocked(updateSong).mockResolvedValue({ data: null, error: new Error('nope') } as never);
  let ok: boolean | undefined;
  await act(async () => void (ok = await page.set!(SONG, 'learning', { quiet: true })));
  expect(ok).toBe(false);
  expect(screen.queryByText(ERROR)).toBeNull();
  await act(async () => void (await page.set!(SONG, 'learning')));
  expect(screen.getByText(ERROR)).toBeTruthy();
  vi.mocked(updateSong).mockResolvedValue({ data: SONG, error: null } as never);
  await act(async () => void (await page.set!(SONG, 'learning')));
  expect(screen.queryByText(ERROR)).toBeNull();
});
