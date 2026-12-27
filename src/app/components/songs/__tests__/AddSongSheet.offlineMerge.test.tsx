/**
 * Add song's "how to start" steps (cases 43, 44) together with songs made with
 * no signal (317): what a waiting song opens on, several iReal Pro songs with no
 * signal, a file with no signal, and a sheet closed during an import. A real
 * supabase-js client whose fetch fails, with the real quickAddSong and queue.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

const net = vi.hoisted(() => ({ calls: [] as string[] }));
const toast = vi.hoisted(() => vi.fn());
/** Holds the adds back, so a sheet can be closed while an import runs. */
const gate = vi.hoisted(() => ({ wait: null as Promise<void> | null }));

vi.mock('@/lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const failingFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    net.calls.push(`${init?.method || 'GET'} ${String(input).replace(/\?.*/, '')}`);
    throw new TypeError('Failed to fetch');
  };
  const supabase = createClient('https://probe.supabase.co', 'sb_publishable_probe', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: failingFetch as typeof fetch },
  });
  Object.defineProperty((supabase as any).rest, 'retry', { configurable: true, get: () => false, set: () => {} });
  const user = { id: 'u-admin', email: 'admin@example.com' };
  (supabase.auth as any).getUser = async () => ({ data: { user }, error: null });
  return {
    supabase,
    isDemoMode: false,
    getSafeUser: () => supabase.auth.getUser(),
    getSessionOfflineSafe: async () => ({ session: { user }, offline: true }),
  };
});
vi.mock('@/lib/services/quickAddSong', async (orig) => {
  const real = await orig<typeof import('@/lib/services/quickAddSong')>();
  return {
    ...real,
    quickAddSong: async (input: Parameters<typeof real.quickAddSong>[0]) => {
      if (gate.wait) await gate.wait;
      return real.quickAddSong(input);
    },
  };
});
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
import { resetAddingNow } from '@/lib/services/quickAddSong';
import { scrambleMusic } from '@/lib/ireal';
import type { Song } from '@/lib/services/songs';

const PLAIN = '{*AT44C^7 A-7 |D-7 G7 |N1E-7 A7 }|N2D-7 G7 |C6 |x Z';
const songField = (title: string, key: string, bpm: string) => [title, 'Doe Jane', '', 'Ballad', key, '', scrambleMusic(PLAIN), 'Jazz-Ballad', bpm, '1'].join('=');
const LIST = `irealb://${encodeURIComponent([songField('Harbor Lights', 'G', '72'), songField('Harbor Lights (live)', 'A', '88'), 'Hudson Book'].join('==='))}`;
const ONE_UNCHECKED = 'No signal: we can’t check whether this song is already in your library.';
const MANY_UNCHECKED = 'No signal: we can’t check whether these songs are already in your library.';

const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:u-admin') || '[]') as { type: string; payload: any }[];
const tickAndImport = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^From iReal Pro/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Search the forum' }), { target: { value: 'Harbor Lights' } });
  fireEvent.paste(screen.getByLabelText('iReal Pro link'), { clipboardData: { getData: () => LIST } });
  const go = await screen.findByRole('button', { name: 'Import 2 songs' });
  await act(async () => {
    fireEvent.click(go);
  });
};

beforeEach(() => {
  resetAddingNow();
  localStorage.clear();
  net.calls.length = 0;
  gate.wait = null;
  toast.mockReset();
  setOnline(false);
  setOfflineQueueUser('u-admin');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe('a waiting song opened to change it (317 with 43)', () => {
  it('opens on the form with its values, not on how to start', () => {
    const waiting = { id: 'w1', band_id: 'band-1', title: 'Ferry Lights', artist: 'The Hudson Trio', key: 'D', bpm: 96, status: 'learning' } as Song;
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} waiting={waiting} />);
    expect(screen.queryByRole('button', { name: /^From iReal Pro/ })).toBeNull();
    expect((screen.getByLabelText(/song title/i) as HTMLInputElement).value).toBe('Ferry Lights');
    expect((screen.getByLabelText('Original artist') as HTMLInputElement).value).toBe('The Hudson Trio');
    expect(screen.getByLabelText('Key')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Learning' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    // It is the waiting song: nothing to check against the library.
    expect(screen.queryByText(ONE_UNCHECKED)).toBeNull();
  });
});

describe('with no signal the check for the same song can’t run, and the sheet says so', () => {
  it('one song: said on the form and again when it is kept', async () => {
    const onKept = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} onKept={onKept} />);
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));
    expect(screen.getByText(ONE_UNCHECKED)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/song title/i), { target: { value: 'Brooklyn Bridge Blues' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    });
    await waitFor(() => expect(onKept).toHaveBeenCalledTimes(1));
    expect(toast.mock.calls[0][0]).toContain('We couldn’t check whether it’s already in your library.');
  });

  it('several from iReal Pro: every one is kept, none reported as added, and the check is said', async () => {
    const onSaved = vi.fn();
    const onSavedMany = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={onSaved} onSavedMany={onSavedMany} />);
    fireEvent.click(screen.getByRole('button', { name: /^From iReal Pro/ }));
    expect(screen.getByText(MANY_UNCHECKED)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Other ways to start' }));
    await tickAndImport();
    await waitFor(() => expect(onSavedMany).toHaveBeenCalledTimes(1));
    expect(queued().map((m) => m.payload.row.title)).toEqual(['Harbor Lights', 'Harbor Lights (live)']);
    const [added, info] = onSavedMany.mock.calls[0];
    expect(added).toEqual([]);
    expect(info.kept.map((s: Song) => s.title)).toEqual(['Harbor Lights', 'Harbor Lights (live)']);
    expect(info.late).toBe(false);
    expect(onSaved).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      '2 songs saved on this device, sent when you’re back online. We couldn’t check whether these songs are already in your library.',
      'info',
    );
  });

  it('where the caller takes one song at a time, the kept ones are handed over as kept', async () => {
    const onSaved = vi.fn();
    const onKept = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={onSaved} onKept={onKept} />);
    await tickAndImport();
    await waitFor(() => expect(onKept).toHaveBeenCalledTimes(2));
    expect(onKept.mock.calls.every((c) => c[1].queued && !c[1].late)).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('From a file with no signal', () => {
  it('says files need a connection', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    const input = document.querySelector('[data-quick-add-file]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File([new Uint8Array(2048)], 'hudson-demo.mp3', { type: 'audio/mpeg' })] } });
    });
    await screen.findByText('Files need a connection. Add the song now and the file later.');
    expect(screen.getByRole('button', { name: 'Add song: Add without the file' })).toBeTruthy();
  });
});

describe('closed during an import of several songs', () => {
  it.each([['with onSavedMany', true], ['one at a time', false]])('the sheet opened since is left as it is (%s)', async (_name, many) => {
    let release = () => {};
    gate.wait = new Promise<void>((r) => (release = r));
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const onKept = vi.fn();
    const onSavedMany = vi.fn();
    const el = (open: boolean) => (
      <AddSongSheet open={open} onClose={onClose} bandId="band-1" isAdmin onSaved={onSaved} onKept={onKept} {...(many ? { onSavedMany } : {})} />
    );
    const { rerender } = render(el(true));
    await tickAndImport();
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(el(false));
    rerender(el(true));
    await act(async () => {
      release();
    });
    await waitFor(() => expect(queued()).toHaveLength(2));
    if (many) {
      await waitFor(() => expect(onSavedMany).toHaveBeenCalledTimes(1));
      expect(onSavedMany.mock.calls[0][1]).toMatchObject({ late: true });
    } else {
      await waitFor(() => expect(onKept).toHaveBeenCalledTimes(2));
      expect(onKept.mock.calls.every((c) => c[1].late)).toBe(true);
    }
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Write it/ })).toBeTruthy();
    expect(toast.mock.calls.some((c) => String(c[0]).startsWith('2 songs saved on this device'))).toBe(true);
  });
});
