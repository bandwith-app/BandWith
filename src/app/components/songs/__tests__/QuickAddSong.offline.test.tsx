/**
 * Case 317: Add song with no signal, or a weak one. A real supabase-js client
 * whose fetch fails like a phone with no signal (or never answers), with the
 * real quickAddSong / songs / songFiles services (probe of 12-21).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

const net = vi.hoisted(() => ({ calls: [] as string[], hang: false }));
const toast = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const failingFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    net.calls.push(`${init?.method || 'GET'} ${String(input).replace(/\?.*/, '')}`);
    if (net.hang) return new Promise<Response>(() => {});
    throw new TypeError('Failed to fetch');
  };
  const supabase = createClient('https://probe.supabase.co', 'sb_publishable_probe', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: failingFetch as typeof fetch },
  });
  // As the app does (supabase.ts): no library retries while navigator.onLine is false.
  Object.defineProperty((supabase as any).rest, 'retry', { configurable: true, get: () => (navigator.onLine === false ? false : undefined), set: () => {} });
  const user = { id: 'u-admin', email: 'admin@example.com' };
  (supabase.auth as any).getUser = async () => ({ data: { user }, error: null });
  return {
    supabase,
    isDemoMode: false,
    getSafeUser: () => supabase.auth.getUser(),
    getSessionOfflineSafe: async () => ({ session: { user }, offline: true }),
  };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-admin', email: 'admin@example.com' }, profile: null }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), success: vi.fn(), error: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/appToast', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/appToast')>()), showAppToast: toast }));

import { AddSongSheet } from '@/app/components/songs/QuickAddSong';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { resetAddingNow } from '@/lib/services/quickAddSong';

const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:u-admin') || '[]') as { type: string; payload: any }[];

beforeEach(() => {
  resetAddingNow();
  localStorage.clear();
  net.calls.length = 0;
  net.hang = false;
  toast.mockReset();
  setOnline(false);
  setOfflineQueueUser('u-admin');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setOnline(true);
});

const title = () => screen.getByLabelText(/song title/i) as HTMLInputElement;
/** An admin chooses how to start first (case 43). */
const writeIt = () => fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));

describe('317: Add song with no signal', () => {
  it('the song is kept on the phone and the sheet closes as after a normal add', async () => {
    const onSaved = vi.fn();
    const onKept = vi.fn();
    const onClose = vi.fn();
    render(<AddSongSheet open onClose={onClose} bandId="band-1" isAdmin onSaved={onSaved} onKept={onKept} />);
    writeIt();
    fireEvent.change(title(), { target: { value: 'Brooklyn Bridge Blues' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    });
    await waitFor(() => expect(onKept).toHaveBeenCalledTimes(1));
    expect(onKept.mock.calls[0][0]).toMatchObject({ title: 'Brooklyn Bridge Blues', band_id: 'band-1' });
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.queryByText(/could not add the song/i)).toBeNull();
    expect(queued().map((m) => m.type)).toEqual(['create_song']);
    expect(toast).toHaveBeenCalledWith('Saved on this device, sent when you’re back online. We couldn’t check whether it’s already in your library.', 'info');
  });

  it('a member’s suggestion is kept the same way', async () => {
    const onKept = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin={false} onSaved={() => {}} onKept={onKept} />);
    fireEvent.change(title(), { target: { value: 'Coney Island Baby' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Suggest a song' }));
    });
    await waitFor(() => expect(onKept).toHaveBeenCalledTimes(1));
    expect(queued()[0].payload.row).toMatchObject({ title: 'Coney Island Baby', status: 'suggested' });
  });

  it('a file picked offline: said before the tap, and the song goes without it', async () => {
    const onKept = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} onKept={onKept} />);
    // From a file (case 43).
    const input = document.querySelector('[data-quick-add-file]') as HTMLInputElement;
    const file = new File([new Uint8Array(2048)], 'hudson-demo.mp3', { type: 'audio/mpeg' });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    await waitFor(() => expect(title().value).toBe('hudson demo'));
    expect(screen.getByText('Files need a connection. Add the song now and the file later.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add song: Add without the file' }));
    });
    await waitFor(() => expect(onKept).toHaveBeenCalledTimes(1));
    expect(queued()[0].payload.row.audio_url).toBeUndefined();
    // Nothing was uploaded.
    expect(net.calls.some((c) => c.includes('/storage/'))).toBe(false);
  });
});

describe('317: weak signal (the phone says online, the server never answers)', () => {
  it('the sheet can be closed while it is saving', async () => {
    setOnline(true);
    net.hang = true;
    const onClose = vi.fn();
    render(<AddSongSheet open onClose={onClose} bandId="band-1" isAdmin onSaved={() => {}} onKept={() => {}} />);
    writeIt();
    fireEvent.change(title(), { target: { value: 'Lie-fi Lullaby' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    });
    // Add was tapped: closing doesn't drop it (it goes on, kept on the phone if no answer comes).
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]);
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /discard/i })).toBeNull();
  });

  it('after 4 s with no answer the song is kept on the phone and the sheet says so', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setOnline(true);
    net.hang = true;
    const onKept = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} onKept={onKept} />);
    writeIt();
    fireEvent.change(title(), { target: { value: 'Lie-fi Lullaby' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });
    await waitFor(() => expect(onKept).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith('No answer from the server. Saved on this device, it will be sent when the signal is back. We couldn’t check whether it’s already in your library.', 'info');
    expect(queued().map((m) => m.type)).toEqual(['create_song']);
  });

  it('closed while saving and opened again: the late answer never closes the new sheet (review 12-21 #5)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setOnline(true);
    net.hang = true;
    const onClose = vi.fn();
    const onKept = vi.fn();
    const el = (open: boolean) => <AddSongSheet open={open} onClose={onClose} bandId="band-1" isAdmin onSaved={() => {}} onKept={onKept} />;
    const { rerender } = render(el(true));
    writeIt();
    fireEvent.change(title(), { target: { value: 'Lie-fi Lullaby' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    });
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]);
    rerender(el(false));
    rerender(el(true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });
    await waitFor(() => expect(onKept).toHaveBeenCalledTimes(1));
    expect(onKept.mock.calls[0][1]).toMatchObject({ late: true, queued: true });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith('No answer from the server. Saved on this device, it will be sent when the signal is back. We couldn’t check whether it’s already in your library.', 'info');
  });
});
