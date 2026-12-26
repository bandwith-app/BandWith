import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

// 2.0: "New rehearsal" in a setlist's options opens the page that makes one, with that setlist in it.
const me = vi.hoisted(() => ({ admin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: me.admin }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: me.admin }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
// The song page (U2.4) reads My notes for the open song.
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

const song = { id: 'song-1', band_id: 'band-1', title: 'Paper Boats', artist: 'The Harbor Lights', duration_seconds: 200, status: 'ready', genre: null };
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [song, { ...song, id: 'song-2', title: 'First Light' }], error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1 }], error: null })),
  getSetlist: vi.fn(async () => ({
    data: { id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1, songs: [{ id: 'ss-1', setlist_id: 'sl-1', song_id: 'song-1', position: 0, set_number: 1 }, { id: 'ss-2', setlist_id: 'sl-1', song_id: 'song-2', position: 1, set_number: 1, key: 'D' }] },
    error: null,
  })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
  getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })),
  getUpcomingGigsForSetlists: vi.fn(async () => ({ data: [], error: null })),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

beforeEach(() => setOfflineQueueUser('me'));
afterEach(() => {
  cleanup();
  me.admin = true;
});

const openOptions = async () => {
  fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
  fireEvent.click(await screen.findByText('Wedding main set'));
  await screen.findByRole('button', { name: /back to repertoire/i });
  const more = await screen.findAllByRole('button', { name: /^options$/i });
  fireEvent.click(more[more.length - 1]);
  await screen.findByRole('button', { name: /export setlist/i });
};

describe('New rehearsal from a setlist', () => {
  it('an admin starts one with its songs, in their order and in the keys this setlist plays them in', async () => {
    const onNewRehearsal = vi.fn();
    render(<SetlistManagerView onClose={() => {}} onNewRehearsal={onNewRehearsal} />);
    await openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'New rehearsal' }));
    expect(onNewRehearsal).toHaveBeenCalledExactlyOnceWith('band-1', ['song-1', 'song-2'], { 'song-2': 'D' });
  });

  it('a member, who can only propose one, doesn’t have it', async () => {
    me.admin = false;
    render(<SetlistManagerView onClose={() => {}} onNewRehearsal={vi.fn()} />);
    await openOptions();
    expect(screen.queryByRole('button', { name: 'New rehearsal' })).toBeNull();
  });
});
