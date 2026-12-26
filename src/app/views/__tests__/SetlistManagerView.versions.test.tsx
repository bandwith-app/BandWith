/**
 * One song list with versions: what the Repertoire does around the song's page. The page itself is stood in for,
 * so a Save and the version on screen can be asked for directly.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => {
  const band = { id: 'vs', name: 'Velvet Static', user_role: 'admin', members: [] };
  const ctx = () => ({ selectedBand: band, bands: [band], isAdmin: true });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn(), light: vi.fn() } }));
vi.mock('@/lib/offline/networkStatus', async (o) => ({ ...(await o<object>()), getIsNetworkOnline: () => true }));
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlist: vi.fn(), propose: vi.fn(), bring: vi.fn(), getSong: vi.fn() }));
vi.mock('@/lib/services/mySongs', async (o) => ({ ...(await o<object>()), proposeSong: svc.propose, bringSongs: svc.bring }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: svc.getSongs,
  getSetlist: svc.getSetlist,
  getSong: svc.getSong,
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'vs', name: 'Rooftop set', song_count: 3 }], error: null })),
  getSongUsage: vi.fn(async () => null),
  getBandGenres: vi.fn(async () => ({ data: [], error: null })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(), createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));
const places = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/app/components/mysongs/RepertoirePlaces', async (o) => ({ ...(await o<object>()), useRepertoirePlace: () => places.value }));

interface Shown { song: { id: string; band_id: string; bpm: number } | null; version: { name: string; onOpen: () => void } | null; setlist: { index: number; name: string; prev: { id: string } | null; next: { id: string } | null; go: (dir: 1 | -1) => void; changeKey?: () => void } | null; onEdited: (a: object, b: object) => void }
const page = vi.hoisted(() => ({ now: null as unknown }));
vi.mock('@/app/components/songs/SongPage', async (o) => ({ ...(await o<object>()), SongPage: (p: unknown) => { page.now = p; return null; } }));
const shown = () => page.now as Shown;

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { isOnlyMine } from '@/lib/mySongs/onlyMine';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { enqueueMutation, getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';

const song = (id: string, title: string, band_id = 'vs', over: object = {}) => ({ id, band_id, title, artist: 'Hudson Line', key: 'G', bpm: 100, duration_seconds: 200, status: 'ready', genre: null, lyrics: `[G]${title} words`, notes: null, ...over });
const songs = [song('s1', 'Porch Song'), song('s2', 'Ferry Lights'), song('s3', 'Valerie')];
const mine = song('m2', 'Ferry Lights', 'my-space', { bpm: 104 });
const VS = { id: 'vs', name: 'Velvet Static', user_role: 'admin', members: [] };
const link = { id: 'l', song_id: 'm2', band_id: 'vs', band_name: 'Velvet Static', source_song_id: 's2', base: songs[1], member: true, song: songs[1], files: null, proposal: null };

beforeEach(() => {
  localStorage.clear();
  places.value = {
    place: 'band', band: VS, bands: [VS], openBand: VS, canAll: true, mineId: 'my-space', go: vi.fn(), open: null, links: [link],
    lists: { vs: { songs, setlists: [] }, 'my-space': { songs: [mine], setlists: [] } },
    one: [{ mine: null, bands: [songs[0]] }, { mine, bands: [songs[1]] }, { mine: null, bands: [songs[2]] }],
    readAll: vi.fn(), others: [], nameOf: (id: string) => (id === 'vs' ? 'Velvet Static' : ''), refresh: vi.fn(), failed: false, retry: vi.fn(),
  };
  svc.getSongs.mockResolvedValue({ data: songs, error: null });
  svc.getSong.mockReset().mockResolvedValue({ data: null, error: null });
  svc.bring.mockReset();
  svc.propose.mockReset().mockResolvedValue({ data: { status: 'added' }, error: null });
  svc.getSetlist.mockResolvedValue({
    data: { id: 'sl-1', band_id: 'vs', name: 'Rooftop set', songs: ['s1', 's2', 's3'].map((id, i) => ({ id: `ss-${i}`, setlist_id: 'sl-1', song_id: id, position: i, set_number: 1, key: null, song: songs.find((s) => s.id === id) })) },
    error: null,
  });
});
afterEach(cleanup);

const openSet = async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('tab', { name: /^Setlists/ }));
  fireEvent.click(await screen.findByText('Rooftop set'));
  await screen.findAllByText(/^3 songs/);
  fireEvent.click(screen.getByRole('button', { name: /^\d+\s*Ferry Lights/ }));
  await waitFor(() => expect(shown().song?.id).toBe('s2'));
};
const toMine = async () => {
  React.act(() => shown().version!.onOpen());
  fireEvent.click(within(await screen.findByTestId('versions-sheet')).getByRole('button', { name: /^My version/ }));
  await waitFor(() => expect(shown().song?.id).toBe('m2'));
};

describe('on the phone', () => {
  it('what first, one of two; then whose, the only row of chips', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    const rows = await screen.findAllByRole('tablist');
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['Songs & setlists', 'Whose songs']);
    await waitFor(() => expect(within(rows[0]).getAllByRole('tab').map((x) => x.textContent)).toEqual(['Songs· 3', 'Setlists· 1']));
    expect(within(rows[1]).getAllByRole('tab').map((x) => x.textContent)).toEqual(['All', 'My songs', 'Velvet Static']);
    expect(screen.queryByRole('button', { name: /^(Songs|Setlists)/ })).toBeNull();
  });
});

describe('my version, opened from a band’s setlist', () => {
  it('takes the page; its place, Previous and Next stay the band’s, and Next shows the band’s next song', async () => {
    await openSet();
    expect(shown().version?.name).toBe('Velvet Static');
    expect(shown().setlist?.changeKey).toBeTruthy();
    await toMine();
    expect(shown().version?.name).toBe('My version');
    expect(shown().setlist).toMatchObject({ index: 1, name: 'Rooftop set', prev: { id: 's1' }, next: { id: 's3' } });
    // The setlist's key is the band's: not moved from my version.
    expect(shown().setlist?.changeKey).toBeUndefined();
    React.act(() => shown().setlist!.go(1));
    await waitFor(() => expect(shown().song).toMatchObject({ id: 's3', band_id: 'vs' }));
    expect(shown().setlist?.index).toBe(2);
    // Back on that song: the band's again.
    React.act(() => shown().setlist!.go(-1));
    await waitFor(() => expect(shown().song?.id).toBe('s2'));
  });
});

describe('after a Save of mine', () => {
  const save = (bpm: number) => React.act(() => shown().onEdited(mine, { ...mine, bpm }));
  const sheet = () => screen.queryByTestId('update-bands-sheet');

  it('with no signal it asks too; a yes not sent yet is dropped when mine is changed again', async () => {
    setOfflineQueueUser('me');
    reportNetworkStatus(false);
    try {
      await openSet();
      await toMine();
      await enqueueMutation('share_version', { songId: 'm2', bandId: 'vs' });
      await React.act(async () => shown().onEdited(mine, { ...mine, bpm: 108 }));
      expect(await screen.findByTestId('update-bands-sheet')).toBeTruthy();
      expect(await getPendingMutations()).toEqual([]);
    } finally {
      reportNetworkStatus(true);
    }
  });

  it('asks once: "Only my version" is remembered for that song, and Versions still has it', async () => {
    await openSet();
    await toMine();
    save(108);
    await waitFor(() => expect(sheet()).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Only my version' }));
    await waitFor(() => expect(sheet()).toBeNull());
    expect(isOnlyMine('m2')).toBe(true);
    save(110);
    await new Promise((r) => setTimeout(r, 50));
    expect(sheet()).toBeNull();
    React.act(() => shown().version!.onOpen());
    fireEvent.click(await screen.findByRole('button', { name: 'Update Velvet Static' }));
    await waitFor(() => expect(sheet()).toBeTruthy());
    fireEvent.click(within(sheet()!.closest<HTMLElement>('[role="dialog"]')!).getByRole('button', { name: 'Update Velvet Static' }));
    await waitFor(() => expect(svc.propose).toHaveBeenCalled());
    await waitFor(() => expect(isOnlyMine('m2')).toBe(false));
  });
});

describe('Make my version, from the song’s Options', () => {
  const row = () => (page.now as { mySongs: { action: { label: string; working: string; work: () => Promise<string | null> } } }).mySongs.action;
  const open = async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Porch Song/ }));
    await waitFor(() => expect(shown().song?.id).toBe('s1'));
    expect([row().label, row().working]).toEqual(['Make my version', 'Making…']);
  };

  it('done: it opens in place', async () => {
    svc.bring.mockResolvedValue({ data: { added: 1, there: 0, setlist_id: null }, error: null, links: [{ ...link, id: 'l1', song_id: 'm1', source_song_id: 's1' }] });
    svc.getSong.mockResolvedValue({ data: song('m1', 'Porch Song', 'my-space'), error: null });
    await open();
    await React.act(async () => expect(await row().work()).toBeNull());
    expect(shown().song?.id).toBe('m1');
  });

  it('it can’t: the row gets the words, and the band’s stays on the page', async () => {
    svc.bring.mockResolvedValue({ data: null, error: { code: '', message: 'TypeError: Failed to fetch' }, links: null });
    await open();
    await React.act(async () => expect(await row().work()).toBe('Couldn’t make your version. Check your connection and try again.'));
    expect(shown().song?.id).toBe('s1');
  });
});
