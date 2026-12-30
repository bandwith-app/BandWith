import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// 12-11 simpler sets: the Repertoire editor builds sets like a gig does.
// "New set" makes Set 2 and opens the picker for it; a song picked there
// that is in Set 1 moves (a song is in a setlist once). Made-up band (New York).

vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: any) => (
    <div>
      <p>picker for {p.overline}</p>
      <p>elsewhere: {Object.entries(p.elsewhere || {}).map(([k, v]) => `${k}=${v}`).join(',')}</p>
      <button type="button" onClick={p.onClose}>picker: close</button>
      <button type="button" onClick={() => p.onSelectMultiple([{ id: 'song-a', title: 'Empire State of Mind', artist: 'Jay-Z' }])}>
        picker: add Empire State of Mind
      </button>
    </div>
  ),
}));

const songs = [
  { id: 'song-a', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', key: 'C', duration_seconds: 200, status: 'ready', genre: null },
  { id: 'song-b', band_id: 'band-1', title: 'Brooklyn Bridge', artist: 'Trad.', duration_seconds: 180, status: 'ready', genre: null },
];
const svc = vi.hoisted(() => ({ replaceSetlistSongs: vi.fn(), key: null as string | null }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: songs, error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 2 }], error: null })),
  getSetlist: vi.fn(async (id: string) => ({
    data: { id, band_id: 'band-1', name: 'Rooftop Session', song_count: 2, songs: [
      { id: 'row-1', setlist_id: id, song_id: 'song-a', position: 1, set_number: 1, key: svc.key },
      { id: 'row-2', setlist_id: id, song_id: 'song-b', position: 2, set_number: 1 },
    ] },
    error: null,
  })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: svc.replaceSetlistSongs, bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { APP_TOAST_DISMISS_EVENT, APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';
// The signed-in account, as the app sets it (saves look at its offline queue first, 317).
setOfflineQueueUser('me');

afterEach(() => {
  cleanup();
  svc.replaceSetlistSongs.mockReset();
  svc.key = null;
});

describe('Repertoire setlist editor: set blocks', () => {
  it('New set → Set 2; a song added there moves from Set 1 and saves as set 2', async () => {
    svc.replaceSetlistSongs.mockResolvedValueOnce({ error: null, previous: [] });
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    // Back stays in reach all the way down a long setlist, in reading and in editing.
    expect((await screen.findByRole('button', { name: 'Back to repertoire' })).parentElement!.classList.contains('sticky')).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByDisplayValue('Rooftop Session');
    expect(screen.queryByText(/add songs from library/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    expect(await screen.findByText('picker for Set 2')).toBeTruthy();
    expect(screen.getByText('elsewhere: song-a=Set 1,song-b=Set 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'picker: add Empire State of Mind' }));

    expect(await screen.findByRole('button', { name: 'Add songs to Set 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set 1 options' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual([
      { id: 'row-2', song_id: 'song-b', set_number: 1 },
      { id: 'row-1', song_id: 'song-a', set_number: 2 },
    ]);
  });

  it('a set removed from its ··· leaves the setlist', async () => {
    svc.replaceSetlistSongs.mockResolvedValueOnce({ error: null, previous: [] });
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByDisplayValue('Rooftop Session');
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(await screen.findByRole('button', { name: 'picker: add Empire State of Mind' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Set 1 options' }));
    fireEvent.click(await screen.findByRole('button', { name: /remove set/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Set 1 options' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual([{ id: 'row-1', song_id: 'song-a', set_number: 1 }]);
  });

  /** What a toast's Undo does, as the app shows it. */
  const toasts: AppToast[] = [];
  const hear = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
  const closed: string[] = [];
  const hearClosed = (e: Event) => closed.push((e as CustomEvent<{ id: string }>).detail.id);
  beforeEach(() => {
    toasts.length = 0;
    closed.length = 0;
    window.addEventListener(APP_TOAST_EVENT, hear);
    window.addEventListener(APP_TOAST_DISMISS_EVENT, hearClosed);
  });
  afterEach(() => {
    window.removeEventListener(APP_TOAST_EVENT, hear);
    window.removeEventListener(APP_TOAST_DISMISS_EVENT, hearClosed);
    reportNetworkStatus(true);
  });
  const undo = () => {
    const last = toasts[toasts.length - 1];
    expect(last?.action?.label).toBe('Undo');
    act(() => last.action!.onClick());
    return last;
  };
  const edit = async (key: string | null = null) => {
    svc.key = key;
    svc.replaceSetlistSongs.mockResolvedValueOnce({ error: null, previous: [] });
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByDisplayValue('Rooftop Session');
  };
  /** The first song's row, as it reads. */
  const jay = () => screen.getByText('Empire State of Mind').closest('li')!.textContent!.replace(/\s+/g, ' ');
  const removeFirst = () => fireEvent.click(screen.getAllByRole('button', { name: /^remove/i })[0]);
  const addAgain = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(await screen.findByRole('button', { name: 'picker: add Empire State of Mind' }));
  };
  const save = async () => fireEvent.click(await screen.findByRole('button', { name: /save setlist/i }));
  const BACK = [
    { id: 'row-2', song_id: 'song-b', set_number: 1 },
    { id: 'row-1', song_id: 'song-a', set_number: 2 },
  ];

  it('New set, the picker closed with nothing: no empty set is left, nothing to save (366)', async () => {
    await edit();
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(await screen.findByRole('button', { name: 'picker: close' }));
    expect(screen.queryByRole('button', { name: 'Add songs to Set 2' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to repertoire' }));
    expect(screen.queryByText('Save the setlist changes?')).toBeNull();
  });

  it('Add spares: the songs picked are the Spares, not songs of Set 1 (366)', async () => {
    await edit();
    fireEvent.click(screen.getByRole('button', { name: 'Add spares' }));
    expect(await screen.findByText('picker for Spares')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'picker: add Empire State of Mind' }));
    expect(await screen.findByRole('button', { name: 'Spares options' })).toBeTruthy();
    // The head counts what the total does: not the spare.
    expect(screen.getByText('Setlist · 1 song')).toBeTruthy();
    await save();
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual([
      expect.objectContaining({ id: 'row-2', set_number: 1 }),
      expect.objectContaining({ id: 'row-1', set_number: 2, spare: true }),
    ]);
  });

  it('spares added while the latest version is on its way are still spares (366)', async () => {
    await edit();
    svc.replaceSetlistSongs.mockReset();
    svc.replaceSetlistSongs.mockResolvedValueOnce({ error: null, conflict: true, previous: [] });
    removeFirst();
    await save();
    const reload = await screen.findByRole('button', { name: /load the latest/i });
    let come: (v: unknown) => void = () => {};
    const { getSetlist } = await import('@/lib/services/songs');
    const latest = await getSetlist('sl-a');
    vi.mocked(getSetlist).mockImplementationOnce(() => new Promise((r) => (come = r as typeof come)));
    fireEvent.click(reload);
    fireEvent.click(screen.getByRole('button', { name: 'Add spares' }));
    fireEvent.click(await screen.findByRole('button', { name: 'picker: add Empire State of Mind' }));
    await act(async () => come(latest));
    expect(await screen.findByRole('button', { name: 'Spares options' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Spares' }).textContent).toContain('Empire State of Mind');
  });

  it('a song taken out and added again before saving is the one it was: its key on the row, its row (and so its notes)', async () => {
    await edit('E');
    expect(jay()).toMatch(/E.*\+4/);
    removeFirst();
    await addAgain();
    await screen.findByText('Empire State of Mind');
    expect(jay()).toMatch(/E.*\+4/);
    await save();
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual(BACK);
  });

  it('with no signal too: what waits names the row it had', async () => {
    await edit('E');
    reportNetworkStatus(false);
    removeFirst();
    await addAgain();
    await save();
    await waitFor(async () => expect((await getPendingMutations()).length).toBe(1));
    const [m] = await getPendingMutations();
    expect((m.payload as { songs: { id?: string; song_id: string; set_number: number; key?: string | null }[] }).songs.map(({ id, song_id, set_number, key }) => ({ id, song_id, set_number, key }))).toEqual(
      BACK.map((r) => ({ ...r, key: undefined })),
    );
    localStorage.clear();
  });

  it('Remove song has an Undo: back at its place, nothing to save', async () => {
    await edit('E');
    removeFirst();
    expect(screen.queryByText('Empire State of Mind')).toBeNull();
    expect(undo().message).toBe('“Empire State of Mind” removed');
    expect(jay()).toMatch(/E.*\+4/);
    expect(screen.getByText('Empire State of Mind').compareDocumentPosition(screen.getByText('Brooklyn Bridge')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Nothing to ask about on the way out.
    fireEvent.click(screen.getByRole('button', { name: 'Back to repertoire' }));
    expect(screen.queryByText('Save the setlist changes?')).toBeNull();
  });

  it('Remove set has an Undo: the whole set, at its place', async () => {
    await edit();
    await addAgain();
    fireEvent.click(await screen.findByRole('button', { name: 'Set 1 options' }));
    fireEvent.click(await screen.findByRole('button', { name: /remove set/i }));
    await waitFor(() => expect(screen.queryByText('Brooklyn Bridge')).toBeNull());
    expect(undo().message).toBe('Set 1 removed');
    await save();
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(svc.replaceSetlistSongs.mock.calls[0][1]).toEqual(BACK);
  });

  it('saved: the Undo is gone with the draft', async () => {
    await edit();
    removeFirst();
    await save();
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalledTimes(1));
    expect(closed).toContain(toasts[0].id);
  });

  it('Save is off until something changes; saved, the setlist itself is there to play, and the list has its new minutes', async () => {
    await edit();
    const button = () => screen.getByRole('button', { name: 'Save setlist' });
    expect(button().getAttribute('aria-disabled')).toBe('true');
    await save();
    expect(svc.replaceSetlistSongs).not.toHaveBeenCalled();
    removeFirst();
    expect(button().getAttribute('aria-disabled')).toBeNull();
    await save();
    expect(await screen.findByRole('button', { name: 'Play setlist' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save setlist' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to repertoire' }));
    expect(await screen.findByText('1 song · 3 min')).toBeTruthy();
  });
});

describe('walk 3-R5: the song with no length can be opened while editing', () => {
  it('says to tap it, and its row is there to tap (opening: songPage.test)', async () => {
    const was = songs[1].duration_seconds;
    songs[1].duration_seconds = 0;
    try {
      render(<SetlistManagerView onClose={() => {}} />);
      fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
      fireEvent.click(await screen.findByText('Rooftop Session'));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
      await screen.findByDisplayValue('Rooftop Session');
      expect(screen.getByText('1 song without a duration: tap it, then Edit, for an exact total.')).toBeTruthy();
      expect(screen.getByRole('button', { name: /^\d+\s*Brooklyn Bridge/ })).toBeTruthy();
    } finally {
      songs[1].duration_seconds = was;
    }
  });
});
