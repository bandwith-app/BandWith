/**
 * An iReal Pro import that stops half way, with songs kept on the phone (44 with 317):
 * Try again never adds a song twice, closing says what wasn't added, and nothing typed
 * during an import is lost. The real sheet, service and queue; the server is a small fake
 * whose library, refusals and signal each test sets.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

const toast = vi.hoisted(() => vi.fn());
const server = vi.hoisted(() => ({ songs: [] as Array<{ id: string; title: string; artist?: string }>, refuse: [] as string[], down: false, wait: null as Promise<void> | null }));

vi.mock('@/lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (server.down) throw new TypeError('Failed to fetch');
    const method = init?.method || 'GET';
    if (!String(input).includes('/rest/v1/songs')) return json([]);
    if (method === 'GET') return json(server.songs);
    if (server.wait) await server.wait;
    const body = JSON.parse(String(init?.body));
    const row = Array.isArray(body) ? body[0] : body;
    if (server.refuse.includes(row.title)) return json({ code: '23514', message: 'refused' }, 400);
    const saved = { ...row, id: row.id ?? `s${server.songs.length + 1}` };
    server.songs.push(saved);
    return json(new Headers(init?.headers).get('accept')?.includes('vnd.pgrst.object') ? saved : [saved], 201);
  };
  const supabase = createClient('https://probe.supabase.co', 'sb_publishable_probe', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fakeFetch as typeof fetch },
  });
  Object.defineProperty((supabase as any).rest, 'retry', { configurable: true, get: () => false, set: () => {} });
  const user = { id: 'u-admin', email: 'admin@example.com' };
  (supabase.auth as any).getUser = async () => ({ data: { user }, error: null });
  return { supabase, isDemoMode: false, getSafeUser: () => supabase.auth.getUser(), getSessionOfflineSafe: async () => ({ session: { user }, offline: false }) };
});
vi.mock('@/lib/services/notifications', async (orig) => ({ ...(await orig<typeof import('@/lib/services/notifications')>()), notifySongAdded: vi.fn(async () => {}) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-admin', email: 'admin@example.com' }, profile: null }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), success: vi.fn(), error: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/appToast', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/appToast')>()), showAppToast: toast }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { AddSongSheet } from '../QuickAddSong';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { quickAddSong, resetAddingNow } from '@/lib/services/quickAddSong';
import { scrambleMusic } from '@/lib/ireal';
import type { Song } from '@/lib/services/songs';

const PLAIN = '{*AT44C^7 A-7 |D-7 G7 |N1E-7 A7 }|N2D-7 G7 |C6 |x Z';
const songField = (title: string, key: string, bpm: string) => [title, 'Doe Jane', '', 'Ballad', key, '', scrambleMusic(PLAIN), 'Jazz-Ballad', bpm, '1'].join('=');
const LIST = `irealb://${encodeURIComponent([songField('Harbor Lights', 'G', '72'), songField('Harbor Lights (live)', 'A', '88'), 'Hudson Book'].join('==='))}`;

const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:u-admin') || '[]') as { type: string; payload: any }[];
/** Every copy of a song there will be: on the server, and waiting to go there. */
const copies = (title: string) => server.songs.filter((s) => s.title === title).length + queued().filter((m) => m.payload.row.title === title).length;
const tap = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const importTwo = async () => {
  await tap(/^From iReal Pro/);
  fireEvent.change(screen.getByRole('textbox', { name: 'Search the forum' }), { target: { value: 'Harbor Lights' } });
  fireEvent.paste(screen.getByLabelText('iReal Pro link'), { clipboardData: { getData: () => LIST } });
  const go = await screen.findByRole('button', { name: 'Import 2 songs' });
  await act(async () => {
    fireEvent.click(go);
  });
};
const sheet = (extra: Partial<React.ComponentProps<typeof AddSongSheet>> = {}) => (
  <AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} {...extra} />
);

beforeEach(() => {
  resetAddingNow();
  localStorage.clear();
  Object.assign(server, { songs: [], refuse: [], down: false, wait: null });
  toast.mockReset();
  setOnline(true);
  setOfflineQueueUser('u-admin');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe('Try again after an import that stopped half way', () => {
  it('the first song was added, then the signal went: it isn’t kept a second time', async () => {
    server.refuse = ['Harbor Lights (live)'];
    const onSavedMany = vi.fn();
    render(sheet({ onSavedMany }));
    await importTwo();
    await screen.findByRole('button', { name: 'Try again' });
    expect(copies('Harbor Lights')).toBe(1);
    server.refuse = [];
    server.down = true;
    setOnline(false);
    await tap('Try again');
    await waitFor(() => expect(onSavedMany).toHaveBeenCalledTimes(1));
    expect(copies('Harbor Lights')).toBe(1);
    expect(copies('Harbor Lights (live)')).toBe(1);
  });
});

describe('a song waiting on this phone counts as there, even when the server answers', () => {
  it('typed again with the signal back, before it was sent: “already in your library”', async () => {
    const input = { bandId: 'band-1', isAdmin: true, userId: 'u-admin', title: 'Harbor Lights', artist: 'Jane Doe' };
    setOnline(false);
    server.down = true;
    expect((await quickAddSong(input)).queued).toBeTruthy();
    setOnline(true);
    server.down = false;
    expect((await quickAddSong(input)).duplicateOf).toBe('Harbor Lights');
    expect(copies('Harbor Lights')).toBe(1);
  });
});

describe('closed during an import that then fails', () => {
  it('one toast says the failure, how many weren’t added, and what was', async () => {
    let release = () => {};
    server.wait = new Promise<void>((r) => (release = r));
    server.refuse = ['Harbor Lights (live)'];
    const { rerender } = render(sheet({ onSavedMany: vi.fn() }));
    await importTwo();
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]);
    rerender(sheet({ onSavedMany: vi.fn(), open: false }));
    await act(async () => release());
    await waitFor(() => expect(toast).toHaveBeenCalled());
    // The app shows one toast at a time: a second one would hide the failure.
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toContain('1 song wasn’t added.');
    expect(toast.mock.calls[0][0]).toContain('Added 1 song.');
    expect(toast.mock.calls[0][1]).toBe('error');
  });
});

describe('the screen goes away during an import', () => {
  it('a song refused after that is said all the same', async () => {
    let release = () => {};
    server.wait = new Promise<void>((r) => (release = r));
    server.refuse = ['Harbor Lights (live)'];
    const { unmount } = render(sheet({ onSavedMany: vi.fn() }));
    await importTwo();
    unmount();
    await act(async () => release());
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(toast.mock.calls[0][0]).toContain('1 song wasn’t added.');
  });

  it('the band is changed after an import stopped: Try again goes on in the band it started in', async () => {
    server.refuse = ['Harbor Lights (live)'];
    const onSavedMany = vi.fn();
    const { rerender } = render(sheet({ onSavedMany }));
    await importTwo();
    await screen.findByRole('button', { name: 'Try again' });
    server.refuse = [];
    rerender(sheet({ onSavedMany, bandId: 'band-2' }));
    await tap('Try again');
    await waitFor(() => expect(onSavedMany).toHaveBeenCalledTimes(1));
    expect(server.songs.map((x) => (x as { band_id?: string }).band_id)).toEqual(['band-1', 'band-1']);
  });

  it('a new import after that goes to the band chosen now; the songs added before are handed over', async () => {
    server.refuse = ['Harbor Lights (live)'];
    const onSavedMany = vi.fn();
    const { rerender } = render(sheet({ onSavedMany }));
    await importTwo();
    await screen.findByRole('button', { name: 'Try again' });
    server.refuse = [];
    rerender(sheet({ onSavedMany, bandId: 'band-2' }));
    await tap('Import 2 songs');
    await waitFor(() => expect(onSavedMany).toHaveBeenCalledTimes(2));
    expect(onSavedMany.mock.calls[0][0]).toMatchObject([{ title: 'Harbor Lights', band_id: 'band-1' }]);
    expect(onSavedMany.mock.calls[1][0].every((x: Song) => x.band_id === 'band-2')).toBe(true);
    expect(server.songs.filter((x) => x.title === 'Harbor Lights (live)')).toMatchObject([{ band_id: 'band-2' }]);
  });

  it('also when the first song was the one refused, and with the role you have there', async () => {
    server.refuse = ['Harbor Lights'];
    const onSavedMany = vi.fn();
    const { rerender } = render(sheet({ onSavedMany }));
    await importTwo();
    await screen.findByRole('button', { name: 'Try again' });
    server.refuse = [];
    rerender(sheet({ onSavedMany, bandId: 'band-2', isAdmin: false }));
    await tap('Try again');
    await waitFor(() => expect(onSavedMany).toHaveBeenCalledTimes(1));
    expect(server.songs).toMatchObject([
      { band_id: 'band-1', status: 'learning' },
      { band_id: 'band-1', status: 'learning' },
    ]);
  });
});

describe('Other ways to start', () => {
  it('waits for a running import: a song typed meanwhile can’t be lost', async () => {
    let release = () => {};
    server.wait = new Promise<void>((r) => (release = r));
    render(sheet({ onSavedMany: vi.fn() }));
    await importTwo();
    expect((screen.getByRole('button', { name: 'Other ways to start' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => release());
  });

  it('after a stopped import, hands over the songs already added and says so', async () => {
    server.refuse = ['Harbor Lights (live)'];
    const onSavedMany = vi.fn();
    render(sheet({ onSavedMany }));
    await importTwo();
    await screen.findByRole('button', { name: 'Try again' });
    await tap('Other ways to start');
    expect(onSavedMany).toHaveBeenCalledTimes(1);
    expect(onSavedMany.mock.calls[0][0].map((s: Song) => s.title)).toEqual(['Harbor Lights']);
    expect(onSavedMany.mock.calls[0][1]).toMatchObject({ late: true });
    expect(toast.mock.calls.map((c) => c[0])).toEqual(['Added 1 song.']);
    expect(screen.getByRole('button', { name: /^Write it/ })).toBeTruthy();
  });
});

describe('closing a waiting song', () => {
  const waiting = { id: 'w1', band_id: 'band-1', title: 'Ferry Lights', artist: 'The Hudson Trio', key: 'D', status: 'learning' } as Song;
  it('unchanged: closes without asking', () => {
    const onClose = vi.fn();
    render(sheet({ waiting, onClose }));
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Discard this song?')).toBeNull();
  });
  it('changed: asks about the changes, never says the song goes away', async () => {
    render(sheet({ waiting }));
    fireEvent.change(screen.getByLabelText(/song title/i), { target: { value: 'Ferry Lights (slow)' } });
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]);
    expect(await screen.findByText('Discard your changes?')).toBeTruthy();
    expect(screen.queryByText('Discard this song?')).toBeNull();
  });
});
