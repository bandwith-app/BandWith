import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// Add song (2.0): once saved, the list goes to the new song and stays there while the list is read again.
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const songs = vi.hoisted(() => {
  const song = (id: string, title: string) => ({ id, band_id: 'band-1', title, artist: 'June Calloway', duration_seconds: 200, status: 'learning', genre: null });
  return { all: [song('song-1', 'Paper Boats')], fresh: song('song-2', 'Night Ferry') };
});
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [...songs.all], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(), createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
  getSongUsage: vi.fn(async () => null),
  getUpcomingGigsForSetlists: vi.fn(async () => ({ data: [], error: null })),
}));
// The page itself has its own tests: here, only its answer.
vi.mock('@/app/components/songs/editor/SongAddPage', () => ({
  SongAddPage: ({ open, onSaved }: { open: boolean; onSaved: (s: unknown) => void }) =>
    open ? (
      <button
        onClick={() => {
          songs.all.push(songs.fresh);
          onSaved(songs.fresh);
        }}
      >
        Saved
      </button>
    ) : null,
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

let went: (string | null)[] = [];
let away = true;
beforeEach(() => {
  localStorage.setItem('bw-song-page-v2', 'on');
  setOfflineQueueUser('me');
  went = [];
  away = true;
  Element.prototype.scrollIntoView = function (this: Element) {
    if (this.hasAttribute('data-song-row')) went.push(this.getAttribute('data-song-row'));
  };
  // The new song's row, far down the list.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top: away ? 4000 : 300, bottom: away ? 4080 : 380, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  songs.all.length = 1;
});
const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const add = async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click((await screen.findAllByRole('button', { name: /^Add song/ }))[0]);
  fireEvent.click(await screen.findByText('Saved'));
};

it('goes to the new song, and back to it when the list has moved meanwhile', async () => {
  await add();
  await wait(300);
  expect(went.length).toBeGreaterThan(0);
  const first = went.length;
  // The list was read again and stands at its top: the song is out of sight once more.
  await wait(700);
  expect(went.length).toBeGreaterThan(first);
  expect(new Set(went)).toEqual(new Set(['song-2']));
  expect(document.activeElement?.closest('[data-song-row]')?.getAttribute('data-song-row')).toBe('song-2');
});

it('never moves the list under a finger', async () => {
  await add();
  await wait(300);
  const first = went.length;
  fireEvent.pointerDown(document.body);
  await wait(900);
  expect(went.length).toBe(first);
});
