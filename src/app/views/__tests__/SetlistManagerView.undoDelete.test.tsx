import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, configure, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

// On a loaded machine a page takes more than a second to draw: each step waits for what it looks for.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 40_000 });

// U2.5 · Undo instead of "Are you sure?" for songs and setlists: the row
// leaves at once, the real delete waits 10 s (or the screen closing), Undo
// or a failed delete puts it back.
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
// The song page (U2.4) reads My notes for the open song.
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
vi.mock('@/lib/services/deleteUses', () => ({ usesSeen: async () => ({ by: ['setlist:sl-1'], inside: '0.x' }) }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

type Gig = { title: string; date: string };
const svc = vi.hoisted(() => ({
  deleteSong: vi.fn(async (_id: string) => ({ error: null as Error | null })),
  deleteSetlist: vi.fn(async (_id: string) => ({ error: null as Error | null })),
  usage: { setlists: [] as string[], gigs: [] as { title: string; date: string }[] } as null | { setlists: string[]; gigs: { title: string; date: string }[] },
  setlistGigs: [] as { title: string; date: string }[] | null,
}));
const song = { id: 'song-1', band_id: 'band-1', title: 'Paper Boats', artist: 'The Harbor Lights', duration_seconds: 200, status: 'ready', genre: null };
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [song], error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1, total_duration_seconds: 200, rows: [{ id: 'ss-1', setlist_id: 'sl-1', song_id: 'song-1', position: 1, set_number: 1 }], lengths: { 'song-1': 200 } }], error: null })),
  getSetlist: vi.fn(async () => ({
    data: { id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1, songs: [{ id: 'ss-1', setlist_id: 'sl-1', song_id: 'song-1', position: 0, set_number: 1 }] },
    error: null,
  })),
  createSong: vi.fn(), deleteSong: svc.deleteSong, updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: svc.deleteSetlist,
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
  getSongUsage: vi.fn(async () => svc.usage),
  getUpcomingGigsForSetlists: vi.fn(async () => ({ data: svc.setlistGigs, error: svc.setlistGigs ? null : new Error('offline') })),
}));

const copy = vi.hoisted(() => ({ read: vi.fn(async (): Promise<unknown> => null) }));
vi.mock('@/lib/offline/repertoire', async (orig) => ({ ...(await orig<object>()), readRepertoire: copy.read }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { forgetTakenOff, isTakenOff } from '@/lib/takenOffFiles';
import { getSetlists, getSongs } from '@/lib/services/songs';
import { SUGGESTIONS_CHANGED } from '@/lib/services/songSuggestions';
import { flushDeletes, pendingDeletes, resetDeferredDeletes, undoDelete } from '@/lib/deferredDelete';
import { kept } from '@/lib/heldWrites';
import { LIVE_REFUSED_EVENT } from '@/lib/liveOutbox';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

// Signed in, as the app says it to the offline queue (a song's save looks there first).
beforeEach(() => setOfflineQueueUser('me'));

beforeEach(() => {
  resetDeferredDeletes();
  svc.deleteSong.mockClear();
  svc.deleteSetlist.mockClear();
  svc.usage = { setlists: [], gigs: [] };
  svc.setlistGigs = [];
});
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
  __resetDeviceAccount();
  localStorage.clear();
});

/** Part U · U2.4: a song row opens its page; its actions are in Options. */
const songRowFor = (title: RegExp) => screen.queryAllByTestId('rep-song-row').find((el) => title.test(el.textContent || '')) ?? null;
const songOption = async (title: RegExp, action: RegExp) => {
  await waitFor(() => expect(songRowFor(title)).not.toBeNull());
  fireEvent.click(songRowFor(title)!);
  const page = await screen.findByTestId('song-page');
  fireEvent.click(within(page).getByRole('button', { name: /^options$/i }));
  fireEvent.click(await screen.findByRole('button', { name: action }));
};

const songRow = () => songRowFor(/Paper Boats/);

const deleteTheSong = async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await songOption(/Paper Boats/, /^Delete/);
};

const harbor: Gig = { title: 'Harbor Lights', date: '2026-12-05' };

describe('SetlistManagerView · Undo instead of confirm (U2.5)', () => {
  it('a song leaves the list at once, with no "Delete?" question and no delete yet', async () => {
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    expect(screen.queryByRole('alertdialog', { name: /Delete Paper Boats/ })).toBeNull();
    expect(pendingDeletes().map((p) => [p.key, p.label])).toEqual([['song:song-1', 'Paper Boats']]);
    expect(svc.deleteSong).not.toHaveBeenCalled();
  });

  it('what had the song is kept with its delete, for the day it is sent later (review of Dec 26)', async () => {
    setDeviceAccount('me');
    await deleteTheSong();
    await waitFor(() => expect(kept('delete')).toEqual([expect.objectContaining({ what: 'song', ids: ['song-1'], uses: { by: ['setlist:sl-1'], inside: '0.x' } })]));
  });

  it('Undo puts the song back and nothing is deleted', async () => {
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    act(() => {
      undoDelete('song:song-1');
    });
    expect(songRow()).not.toBeNull();
    await act(() => flushDeletes());
    expect(svc.deleteSong).not.toHaveBeenCalled();
  });

  it('it leaves the setlists’ songs and minutes too, and Undo brings it back there', async () => {
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    // In the setlist's row and in the page's totals.
    await waitFor(() => expect(screen.getAllByText('0 songs')).toHaveLength(2));
    act(() => void undoDelete('song:song-1'));
    expect(await screen.findByText('1 song · 3 min')).toBeTruthy();
  });

  it('closing the screen runs the delete now', async () => {
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    cleanup();
    await waitFor(() => expect(svc.deleteSong).toHaveBeenCalledWith('song-1'));
  });

  it('a delete that fails brings the song back', async () => {
    svc.deleteSong.mockResolvedValueOnce({ error: new Error('Failed to fetch') });
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    await act(() => flushDeletes());
    await waitFor(() => expect(songRow()).not.toBeNull());
  });

  it('leaving the screen right after, and the delete fails: the song’s recording is not left marked as gone', async () => {
    Object.assign(song, { audio_url: 'take.mp3' });
    try {
      let fail: () => void = () => {};
      svc.deleteSong.mockImplementationOnce(() => new Promise((done) => (fail = () => done({ error: new Error('Failed to fetch') }))));
      await deleteTheSong();
      await waitFor(() => expect(isTakenOff('song-1', 'take.mp3')).toBe(true));
      cleanup();
      await waitFor(() => expect(svc.deleteSong).toHaveBeenCalled());
      await act(async () => fail());
      await waitFor(() => expect(isTakenOff('song-1', 'take.mp3')).toBe(false));
    } finally {
      delete (song as { audio_url?: string }).audio_url;
      forgetTakenOff();
    }
  });

  it('a setlist: Delete setlist closes the editor, leaves the list, Undo brings it back', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Wedding main set'));
    await screen.findByRole('button', { name: /back to repertoire/i });
    const more = await screen.findAllByRole('button', { name: /^options$/i });
    fireEvent.click(more[more.length - 1]);
    fireEvent.click(await screen.findByRole('button', { name: /delete setlist/i }));
    await waitFor(() => expect(pendingDeletes().map((p) => [p.key, p.label])).toEqual([['setlist:sl-1', 'Wedding main set']]));
    expect(screen.queryByRole('alertdialog', { name: /Delete Wedding main set/ })).toBeNull();
    // The editor and its Options sheet slide out, each with the setlist's name over it.
    await waitFor(() => expect([screen.queryByRole('button', { name: /back to repertoire/i }), screen.queryByText('Wedding main set')]).toEqual([null, null]));
    act(() => {
      undoDelete('setlist:sl-1');
    });
    expect(await screen.findByText('Wedding main set')).toBeTruthy();
    expect(svc.deleteSetlist).not.toHaveBeenCalled();
  });

  // Hub 11-29: the impact warning stays where an upcoming gig is affected.

  it('a song in the setlist of an upcoming gig: asks first, naming the gig, and deletes on Delete', async () => {
    svc.usage = { setlists: ['Wedding main set'], gigs: [harbor] };
    await deleteTheSong();
    const dialog = await screen.findByRole('alertdialog', { name: /Delete Paper Boats\?/ });
    expect(dialog.textContent).toContain('Harbor Lights (Dec 5)');
    expect(pendingDeletes()).toEqual([]);
    expect(songRow()).not.toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Delete$/i }));
    await waitFor(() => expect(svc.deleteSong).toHaveBeenCalledWith('song-1'));
    await waitFor(() => expect(songRow()).toBeNull());
    expect(pendingDeletes()).toEqual([]);
  });

  it("a song whose use can't be checked (offline): asks first", async () => {
    svc.usage = null;
    await deleteTheSong();
    await screen.findByRole('alertdialog', { name: /Delete Paper Boats\?/ });
    expect(pendingDeletes()).toEqual([]);
  });

  it('a song only in setlists with no upcoming gig: undo, no question', async () => {
    svc.usage = { setlists: ['Wedding main set'], gigs: [] };
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    expect(screen.queryByRole('alertdialog', { name: /Delete Paper Boats\?/ })).toBeNull();
    expect(pendingDeletes().map((p) => p.key)).toEqual(['song:song-1']);
  });

  it('a setlist attached to an upcoming gig: asks first, naming the gig', async () => {
    svc.setlistGigs = [harbor];
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Wedding main set'));
    await screen.findByRole('button', { name: /back to repertoire/i });
    const more = await screen.findAllByRole('button', { name: /^options$/i });
    fireEvent.click(more[more.length - 1]);
    fireEvent.click(await screen.findByRole('button', { name: /delete setlist/i }));
    const dialog = await screen.findByRole('alertdialog', { name: /Delete Wedding main set\?/ });
    expect(dialog.textContent).toContain('Harbor Lights (Dec 5)');
    expect(pendingDeletes()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: /^Delete$/i }));
    await waitFor(() => expect(svc.deleteSetlist).toHaveBeenCalledWith('sl-1'));
  });
});

describe('deleted here, it does not come back with an answer asked for before', () => {
  const setlist = { id: 'sl-1', band_id: 'band-1', name: 'Wedding main set', song_count: 1, total_duration_seconds: 200, rows: [{ id: 'ss-1', setlist_id: 'sl-1', song_id: 'song-1', position: 1, set_number: 1 }], lengths: { 'song-1': 200 } };
  const other = { ...song, id: 'song-2', title: 'Tin Roof' };
  const failed = { data: null, error: { code: 'XX000', message: 'boom' } } as never;
  afterEach(() => void copy.read.mockResolvedValue(null));

  /** The copy kept on this device is on screen; `late` is the server's first answer, still to come. */
  const overTheCopy = async () => {
    copy.read.mockResolvedValue({ songs: [song], setlists: [setlist], savedAt: 1 });
    let late: () => void = () => {};
    const wait = new Promise<void>((done) => (late = done));
    vi.mocked(getSongs).mockImplementationOnce(async () => (await wait, { data: [song, other], error: null }) as never);
    vi.mocked(getSetlists).mockImplementationOnce(async () => (await wait, { data: [setlist, { ...setlist, id: 'sl-2', name: 'Rooftop set' }], error: null }) as never);
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(() => expect(songRow()).not.toBeNull());
    return { answer: () => act(async () => late()) };
  };
  /** Read again since: still to answer, or failed. */
  const readAgain = async (how: 'waiting' | 'failed') => {
    const answer = () => (how === 'failed' ? Promise.resolve(failed) : new Promise<never>(() => {}));
    vi.mocked(getSongs).mockImplementationOnce(answer);
    vi.mocked(getSetlists).mockImplementationOnce(answer);
    await act(async () => void window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)));
  };
  const confirmed = async () => fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^Delete$/i }));

  it.each(['waiting', 'failed'] as const)('a song, with the newer read %s', async (how) => {
    svc.usage = { setlists: ['Wedding main set'], gigs: [harbor] };
    const { answer } = await overTheCopy();
    await readAgain(how);
    await songOption(/Paper Boats/, /^Delete/);
    await confirmed();
    await waitFor(() => expect(songRow()).toBeNull());
    await answer();
    await waitFor(() => expect(songRowFor(/Tin Roof/)).not.toBeNull());
    expect(songRow()).toBeNull();
  });

  it('a song whose ten seconds for Undo are over', async () => {
    const { answer } = await overTheCopy();
    await readAgain('failed');
    await songOption(/Paper Boats/, /^Delete/);
    await waitFor(() => expect(songRow()).toBeNull());
    await act(() => flushDeletes());
    expect(svc.deleteSong).toHaveBeenCalledWith('song-1');
    await answer();
    await waitFor(() => expect(songRowFor(/Tin Roof/)).not.toBeNull());
    expect(songRow()).toBeNull();
  });

  it('a song, with no newer read', async () => {
    const { answer } = await overTheCopy();
    await songOption(/Paper Boats/, /^Delete/);
    await waitFor(() => expect(songRow()).toBeNull());
    await act(() => flushDeletes());
    await answer();
    await waitFor(() => expect(songRowFor(/Tin Roof/)).not.toBeNull());
    expect(songRow()).toBeNull();
  });

  it('a song taken back with Undo is there', async () => {
    const { answer } = await overTheCopy();
    await readAgain('failed');
    await songOption(/Paper Boats/, /^Delete/);
    await waitFor(() => expect(songRow()).toBeNull());
    act(() => void undoDelete('song:song-1'));
    await answer();
    await waitFor(() => expect(songRowFor(/Tin Roof/)).not.toBeNull());
    expect(songRow()).not.toBeNull();
  });

  it('an older answer never puts back what a newer save wrote', async () => {
    const saved = { ...song, title: 'Paper Boats', updated_at: '2026-03-02T10:00:00+00:00' };
    vi.mocked(getSongs).mockImplementationOnce(async () => ({ data: [saved], error: null }) as never);
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(() => expect(songRow()).not.toBeNull());
    vi.mocked(getSongs).mockImplementationOnce(async () => ({ data: [{ ...song, title: 'Old Boats', updated_at: '2026-03-01T10:00:00+00:00' }, other], error: null }) as never);
    await act(async () => void window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)));
    await waitFor(() => expect(songRowFor(/Tin Roof/)).not.toBeNull());
    expect(songRow()).not.toBeNull();
    expect(songRowFor(/Old Boats/)).toBeNull();
  });

  // A song made with no signal carries the phone's clock, here an hour ahead of the server's.
  const ahead = () => new Date(Date.now() + 3_600_000).toISOString();
  const fromServer = (ms = 0) => new Date(Date.now() + ms).toISOString().replace('Z', '+00:00');

  it('the phone’s time on the kept copy never beats what the server says', async () => {
    copy.read.mockResolvedValue({ songs: [{ ...song, updated_at: ahead() }], setlists: [setlist], savedAt: 1 });
    let late: () => void = () => {};
    const wait = new Promise<void>((done) => (late = done));
    vi.mocked(getSongs).mockImplementationOnce(async () => (await wait, { data: [{ ...song, title: 'Harbor Boats', updated_at: fromServer() }], error: null }) as never);
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(() => expect(songRow()).not.toBeNull());
    await act(async () => late());
    await waitFor(() => expect(songRowFor(/Harbor Boats/)).not.toBeNull());
    expect(songRow()).toBeNull();
  });

  it('nor does a phone’s time on a row already on screen', async () => {
    vi.mocked(getSongs).mockImplementationOnce(async () => ({ data: [{ ...song, updated_at: ahead() }], error: null }) as never);
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(() => expect(songRow()).not.toBeNull());
    vi.mocked(getSongs).mockImplementationOnce(async () => ({ data: [{ ...song, title: 'Harbor Boats', updated_at: fromServer() }], error: null }) as never);
    await act(async () => void window.dispatchEvent(new Event(SUGGESTIONS_CHANGED)));
    await waitFor(() => expect(songRowFor(/Harbor Boats/)).not.toBeNull());
  });

  it('a server row beats a copy row, whatever their times', async () => {
    copy.read.mockResolvedValue({ songs: [{ ...song, updated_at: fromServer(3_600_000) }], setlists: [setlist], savedAt: 1 });
    let late: () => void = () => {};
    const wait = new Promise<void>((done) => (late = done));
    vi.mocked(getSongs).mockImplementationOnce(async () => (await wait, { data: [{ ...song, title: 'Harbor Boats', updated_at: fromServer() }], error: null }) as never);
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(() => expect(songRow()).not.toBeNull());
    await act(async () => late());
    await waitFor(() => expect(songRowFor(/Harbor Boats/)).not.toBeNull());
  });

  it('one the server would not delete is back with the next read', async () => {
    setDeviceAccount('me');
    await deleteTheSong();
    await waitFor(() => expect(songRow()).toBeNull());
    await act(() => flushDeletes());
    expect(songRow()).toBeNull();
    act(() => void window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { kind: 'delete', userId: 'me' } })));
    await waitFor(() => expect(songRow()).not.toBeNull());
  });

  it('a setlist', async () => {
    svc.setlistGigs = [harbor];
    const { answer } = await overTheCopy();
    await readAgain('failed');
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Wedding main set'));
    await screen.findByRole('button', { name: /back to repertoire/i });
    const more = await screen.findAllByRole('button', { name: /^options$/i });
    fireEvent.click(more[more.length - 1]);
    fireEvent.click(await screen.findByRole('button', { name: /delete setlist/i }));
    await confirmed();
    await waitFor(() => expect(screen.queryByText('Wedding main set')).toBeNull());
    await answer();
    expect(await screen.findByText('Rooftop set')).toBeTruthy();
    expect(screen.queryByText('Wedding main set')).toBeNull();
  });
});
