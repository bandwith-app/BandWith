import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// 1.0.37: a notification about a song or a setlist opens that one, with what
// changed lit, not the list. Made-up band (New York).

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
/** A setlist kept on this device. */
const kept = vi.hoisted(() => ({ setlist: null as unknown }));
vi.mock('@/lib/offline/repertoire', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/offline/repertoire')>();
  return { ...real, keptSetlist: (...a: Parameters<typeof real.keptSetlist>) => kept.setlist ?? real.keptSetlist(...a) };
});
// The real helper, watched.
const lit = vi.hoisted(() => ({ spotlight: vi.fn((_els: HTMLElement[]) => {}) }));
vi.mock('@/lib/spotlight', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/spotlight')>();
  return {
    ...real,
    lightSpot: (els: HTMLElement[]) => {
      lit.spotlight(els);
      real.lightSpot(els);
    },
  };
});

const song = (id: string, title: string, more = {}) => ({ id, band_id: 'band-1', title, artist: 'Ana Ruiz', key: 'A', bpm: 96, duration_seconds: 200, status: 'ready', genre: null, ...more });
const ferry = song('song-ferry', 'Ferry Lights', { lyrics: 'Lights across the river' });
const canal = song('song-canal', 'Canal Street', { notes: 'Capo on 2' });
const row = (id: string, song_id: string, position: number, at: string) => ({ id, setlist_id: 'sl-a', song_id, position, set_number: 1, created_at: at });
const OLD = '2026-12-01T20:00:00.000Z';
const NEW = '2026-12-22T19:00:00.000Z';
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlists: vi.fn(), getSetlist: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: svc.getSongs, getSetlists: svc.getSetlists, getSetlist: svc.getSetlist, getSongUsage: vi.fn(async () => null), getBandGenres: vi.fn(async () => ({ data: [], error: null })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { askSpot, clearSpot, onSpotGone } from '@/lib/spotlight';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

const setlist = { id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 2 };
beforeEach(() => {
  svc.getSongs.mockResolvedValue({ data: [ferry, canal], error: null });
  svc.getSetlists.mockResolvedValue({ data: [setlist], error: null });
  svc.getSetlist.mockResolvedValue({ data: { ...setlist, songs: [row('r1', 'song-ferry', 1, OLD), row('r2', 'song-canal', 2, NEW)] }, error: null });
});
afterEach(() => {
  cleanup();
  act(() => clearSpot());
  gone.length = 0;
  Object.values(svc).forEach((f) => f.mockReset());
  lit.spotlight.mockClear();
});

/** What the app says in its message (AuthenticatedApp). */
const gone: string[] = [];
onSpotGone((line) => gone.push(line));
const marked = () => [...document.querySelectorAll('[data-spotlight]')];
const open = () => render(<SetlistManagerView onClose={() => {}} />);
const songPage = (title: string) => screen.findByRole('dialog', { name: title });
const litNow = () => (lit.spotlight.mock.calls.slice(-1)[0]?.[0] ?? []).map((el: HTMLElement) => el.textContent);

describe('a notification opens its song', () => {
  it('asked before the Repertoire is there: its page, with the key lit', async () => {
    askSpot({ kind: 'song', id: 'song-canal', parts: ['key'] }, { scope: 'repertoire' });
    open();
    await songPage('Canal Street');
    await waitFor(() => expect(lit.spotlight).toHaveBeenCalledTimes(1));
    expect(litNow()[0]).toContain('96 BPM');
    // It stays lit (the page doesn't turn it off by saying it is done).
    await act(async () => {});
    expect(marked()).toHaveLength(1);
  });

  it('over another song open: read again first, so the page shows what changed', async () => {
    open();
    fireEvent.click(await screen.findByText('Ferry Lights'));
    await songPage('Ferry Lights');
    svc.getSongs.mockResolvedValue({ data: [ferry, { ...canal, notes: 'Capo on 4' }], error: null });
    act(() => askSpot({ kind: 'song', id: 'song-canal', parts: ['notes'] }, { scope: 'repertoire' }));
    await songPage('Canal Street');
    await waitFor(() => expect(litNow()[0]).toContain('Capo on 4'));
    expect(lit.spotlight).toHaveBeenCalledTimes(1);
  });

  it('the words lit; nothing named: the song’s name', async () => {
    open();
    await screen.findByText('Ferry Lights');
    act(() => askSpot({ kind: 'song', id: 'song-ferry', parts: ['lyrics'] }, { scope: 'repertoire' }));
    await waitFor(() => expect(litNow()[0]).toContain('Lights across the river'));
    act(() => askSpot({ kind: 'song', id: 'song-ferry', parts: [] }, { scope: 'repertoire' }));
    await waitFor(() => expect(litNow()).toEqual(['Ferry Lights']));
  });

  it('deleted since: the list, and one line says so', async () => {
    askSpot({ kind: 'song', id: 'song-gone', parts: [] }, { scope: 'repertoire' });
    open();
    await waitFor(() => expect(gone).toEqual(['This song is no longer in the repertoire.']));
    expect(screen.getByText('Ferry Lights')).toBeTruthy();
    expect(lit.spotlight).not.toHaveBeenCalled();
  });

  it('a list that can’t be read never says it is gone: Try again opens it', async () => {
    svc.getSongs.mockResolvedValue({ data: null, error: new Error('boom') });
    askSpot({ kind: 'song', id: 'song-canal', parts: ['key'] }, { scope: 'repertoire' });
    open();
    const again = await screen.findByRole('button', { name: /try again/i });
    expect(gone).toEqual([]);
    svc.getSongs.mockResolvedValue({ data: [ferry, canal], error: null });
    fireEvent.click(again);
    await songPage('Canal Street');
    await waitFor(() => expect(lit.spotlight).toHaveBeenCalledTimes(1));
  });
});

describe('a notification opens its setlist', () => {
  it('a song added: its row lit', async () => {
    askSpot({ kind: 'setlist', id: 'sl-a', added: 1 }, { scope: 'repertoire' });
    open();
    expect(await screen.findByRole('heading', { name: 'Rooftop Session', level: 1 })).toBeTruthy();
    await waitFor(() => expect(lit.spotlight).toHaveBeenCalledTimes(1));
    expect(litNow()).toHaveLength(1);
    expect(litNow()[0]).toContain('Canal Street');
  });

  it('songs moved: its name lit, over a song open there', async () => {
    open();
    fireEvent.click(await screen.findByText('Ferry Lights'));
    await songPage('Ferry Lights');
    act(() => askSpot({ kind: 'setlist', id: 'sl-a' }, { scope: 'repertoire' }));
    await waitFor(() => expect(litNow()).toEqual(['Rooftop Session']));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ferry Lights' })).toBeNull());
  });

  it('deleted since: the list of setlists, and one line says so', async () => {
    svc.getSetlist.mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
    askSpot({ kind: 'setlist', id: 'sl-gone' }, { scope: 'repertoire' });
    open();
    await waitFor(() => expect(gone).toEqual(['This setlist is no longer there.']));
    expect(screen.getByText('Rooftop Session')).toBeTruthy();
  });

  it('not loaded for another reason: never said to be gone', async () => {
    svc.getSetlist.mockResolvedValue({ data: null, error: { message: 'boom' } });
    askSpot({ kind: 'setlist', id: 'sl-a' }, { scope: 'repertoire' });
    open();
    expect(await screen.findByText(/could not load this setlist/i)).toBeTruthy();
    expect(gone).toEqual([]);
  });
});

describe('after a notification, the person goes on', () => {
  /** A read that ends when the test says. */
  const slowRead = () => {
    let end!: (v: unknown) => void;
    svc.getSongs.mockImplementationOnce(() => new Promise((r) => (end = r)));
    return (data: unknown[] | null) => act(async () => end({ data, error: data ? null : new Error('boom') }));
  };
  const rep = async () => {
    open();
    await screen.findByText('Ferry Lights');
    await waitFor(() => expect(svc.getSongs).toHaveBeenCalledTimes(1));
  };

  it('the editor opened while the song is read again stays open, with what was typed', async () => {
    await rep();
    const end = slowRead();
    act(() => askSpot({ kind: 'song', id: 'song-canal', parts: ['key'] }, { scope: 'repertoire' }));
    await songPage('Canal Street');
    fireEvent.click(screen.getByRole('button', { name: 'Editor' }));
    const field = await screen.findByDisplayValue('Canal Street');
    fireEvent.change(field, { target: { value: 'Canal Street at Night' } });
    await end([ferry, canal]);
    expect(screen.getByDisplayValue('Canal Street at Night')).toBeTruthy();
    expect(lit.spotlight).not.toHaveBeenCalled();
  });

  it('a song lit once isn’t lit again when it is opened by hand', async () => {
    await rep();
    act(() => askSpot({ kind: 'song', id: 'song-canal', parts: ['key'] }, { scope: 'repertoire' }));
    await waitFor(() => expect(lit.spotlight).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Canal Street' })).toBeNull());
    fireEvent.click(screen.getAllByText('Canal Street')[0]);
    await songPage('Canal Street');
    expect(lit.spotlight).toHaveBeenCalledTimes(1);
  });

  it('left before it was read, and opened again by hand: the list', async () => {
    svc.getSongs.mockImplementationOnce(() => new Promise(() => {}));
    askSpot({ kind: 'song', id: 'song-canal', parts: ['key'] }, { scope: 'repertoire' });
    const { unmount } = open();
    await act(async () => {});
    unmount();
    open();
    await screen.findByText('Ferry Lights');
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Canal Street' })).toBeNull();
    expect(lit.spotlight).not.toHaveBeenCalled();
  });

  it('a gig’s own setlist isn’t looked for here', async () => {
    await rep();
    act(() => askSpot({ kind: 'setlist', id: 'sl-a' }, { scope: 'gig-1' }));
    await act(async () => {});
    expect(svc.getSetlist).not.toHaveBeenCalled();
    expect(svc.getSongs).toHaveBeenCalledTimes(1);
  });

  it('a setlist lit once isn’t lit again when it is opened by hand', async () => {
    await rep();
    act(() => askSpot({ kind: 'setlist', id: 'sl-a', added: 1 }, { scope: 'repertoire' }));
    await waitFor(() => expect(lit.spotlight).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Back to repertoire' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Rooftop Session', level: 1 })).toBeNull());
    fireEvent.click(screen.getByText('Rooftop Session'));
    await screen.findByRole('heading', { name: 'Rooftop Session', level: 1 });
    expect(lit.spotlight).toHaveBeenCalledTimes(1);
  });

  it('a new song that couldn’t be read is said, and never opens later by itself; Try again opens it', async () => {
    await rep();
    svc.getSongs.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    act(() => askSpot({ kind: 'song', id: 'song-new' }, { scope: 'repertoire' }));
    expect(await screen.findByText('Could not load this song.')).toBeTruthy();
    const added = song('song-new', 'Harlem Nights');
    svc.getSongs.mockResolvedValue({ data: [ferry, canal, added], error: null });
    // Read again for another reason (a suggestion accepted elsewhere).
    await act(async () => void window.dispatchEvent(new Event('bw:song-suggestions-changed')));
    await screen.findByText('Harlem Nights');
    expect(screen.queryByRole('dialog', { name: 'Harlem Nights' })).toBeNull();
  });

  it('Try again on that line opens the song', async () => {
    await rep();
    svc.getSongs.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    act(() => askSpot({ kind: 'song', id: 'song-new' }, { scope: 'repertoire' }));
    await screen.findByText('Could not load this song.');
    svc.getSongs.mockResolvedValue({ data: [ferry, canal, song('song-new', 'Harlem Nights')], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await songPage('Harlem Nights');
    await waitFor(() => expect(lit.spotlight).toHaveBeenCalledTimes(1));
  });

  it('gone to the setlists while it is read: it doesn’t open over them, nor on the way back', async () => {
    await rep();
    const end = slowRead();
    act(() => askSpot({ kind: 'song', id: 'song-new' }, { scope: 'repertoire' }));
    fireEvent.click(screen.getByRole('button', { name: /^setlists/i }));
    await end([ferry, canal, song('song-new', 'Harlem Nights')]);
    fireEvent.click(screen.getByRole('button', { name: /^songs/i }));
    await screen.findByText('Harlem Nights');
    expect(screen.queryByRole('dialog', { name: 'Harlem Nights' })).toBeNull();
    expect(lit.spotlight).not.toHaveBeenCalled();
  });

  it('an older copy of the song opens, but nothing old is lit as changed', async () => {
    await rep();
    svc.getSongs.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    act(() => askSpot({ kind: 'song', id: 'song-canal', parts: ['key'] }, { scope: 'repertoire' }));
    await songPage('Canal Street');
    await act(async () => {});
    expect(lit.spotlight).not.toHaveBeenCalled();
  });

  it('the words changed while Chart or Chords is not the view: the view that has them', async () => {
    localStorage.setItem('bw-song-view', 'lyrics');
    svc.getSongs.mockResolvedValue({ data: [ferry, { ...canal, lyrics: '[C]Walking down to [F]Canal Street' }], error: null });
    askSpot({ kind: 'song', id: 'song-canal', parts: ['chords'] }, { scope: 'repertoire' });
    open();
    await songPage('Canal Street');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Chords' }).getAttribute('aria-selected')).toBe('true'));
  });

  it('another notification tapped while the song is read: its own light is left alone', async () => {
    await rep();
    const end = slowRead();
    act(() => askSpot({ kind: 'song', id: 'song-canal', parts: ['key'] }, { scope: 'repertoire' }));
    await songPage('Canal Street');
    const gig = document.body.appendChild(document.createElement('div'));
    gig.dataset.spot = 'todo';
    act(() => askSpot({ kind: 'todo' }));
    await waitFor(() => expect(gig.hasAttribute('data-spotlight')).toBe(true));
    await end([ferry, canal]);
    expect(lit.spotlight).not.toHaveBeenCalled();
    expect(gig.hasAttribute('data-spotlight')).toBe(true);
    gig.remove();
  });

  it('a setlist read after another notification was tapped isn’t lit', async () => {
    await rep();
    let end!: (v: unknown) => void;
    svc.getSetlist.mockImplementationOnce(() => new Promise((r) => (end = r)));
    act(() => askSpot({ kind: 'setlist', id: 'sl-a' }, { scope: 'repertoire' }));
    await act(async () => {});
    act(() => askSpot({ kind: 'todo' }));
    await act(async () => end({ data: { ...setlist, songs: [row('r1', 'song-ferry', 1, OLD)] }, error: null }));
    await screen.findByRole('heading', { name: 'Rooftop Session', level: 1 });
    expect(lit.spotlight).not.toHaveBeenCalled();
  });

  it('the line with Try again leaves once a setlist is opened: it can’t replace it', async () => {
    await rep();
    svc.getSongs.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    act(() => askSpot({ kind: 'song', id: 'song-new' }, { scope: 'repertoire' }));
    await screen.findByText('Could not load this song.');
    fireEvent.click(screen.getByRole('button', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    await screen.findByRole('heading', { name: 'Rooftop Session', level: 1 });
    expect(screen.queryByText('Could not load this song.')).toBeNull();
  });

  it('a setlist that failed to load: Try again opens it, lit', async () => {
    svc.getSetlist.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    askSpot({ kind: 'setlist', id: 'sl-a', added: 1 }, { scope: 'repertoire' });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(litNow()[0]).toContain('Canal Street'));
  });

  it('a setlist from the copy on this device: only its name is lit', async () => {
    svc.getSetlist.mockResolvedValue({ data: null, error: new TypeError('Failed to fetch') });
    kept.setlist = { ...setlist, songs: [row('r1', 'song-ferry', 1, OLD), row('r2', 'song-canal', 2, NEW)] };
    askSpot({ kind: 'setlist', id: 'sl-a', added: 1 }, { scope: 'repertoire' });
    open();
    await waitFor(() => expect(litNow()).toEqual(['Rooftop Session']));
    kept.setlist = null;
  });

  it('the songs couldn’t be read, and the person went on: Try again only reads them', async () => {
    svc.getSongs.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    askSpot({ kind: 'song', id: 'song-canal' }, { scope: 'repertoire' });
    open();
    await screen.findByRole('button', { name: /try again/i });
    fireEvent.click(screen.getByRole('button', { name: /^setlists/i }));
    fireEvent.click(screen.getByRole('button', { name: /^songs/i }));
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
    await screen.findByText('Canal Street');
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Canal Street' })).toBeNull();
  });
});
