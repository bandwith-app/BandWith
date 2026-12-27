/**
 * Case 317: Repertoire with no signal. A real supabase-js client whose fetch
 * fails like a phone with no signal, the real songs service, and the
 * repertoire kept on the phone from an earlier visit (probe of 12-21).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

const net = vi.hoisted(() => ({ calls: [] as string[] }));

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
  Object.defineProperty((supabase as any).rest, 'retry', { configurable: true, get: () => (navigator.onLine === false ? false : undefined), set: () => {} });
  const user = { id: 'me', email: 'me@example.com' };
  (supabase.auth as any).getUser = async () => ({ data: { user }, error: null });
  return {
    supabase,
    isDemoMode: false,
    getSafeUser: () => supabase.auth.getUser(),
    getSessionOfflineSafe: async () => ({ session: { user }, offline: true }),
  };
});
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }), useOptionalBand: () => undefined }));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ user: { id: 'me', email: 'me@example.com' }, profile: null });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '@/app/views/SetlistManagerView';
import { keepRepertoire } from '@/lib/offline/repertoire';
import { saveSetlistOrQueue } from '@/lib/offline/repertoireQueue';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]') as { type: string; payload: any }[];

const song = { id: 'song-a', band_id: 'band-1', title: 'Harlem Nocturne', artist: 'Trad.', duration_seconds: 200, status: 'ready', genre: null };
const song2 = { id: 'song-b', band_id: 'band-1', title: 'Jersey Shore Shuffle', artist: 'Trad.', duration_seconds: 180, status: 'ready', genre: null };
const setlist = {
  id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 1, is_template: false, created_at: '', updated_at: '',
  rows: [{ id: 'row-1', setlist_id: 'sl-a', song_id: 'song-a', position: 1, set_number: 1, created_at: '' }],
};

beforeEach(async () => {
  localStorage.clear();
  // The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
  localStorage.setItem('bw-song-page-v2', 'off');
  net.calls.length = 0;
  setOnline(false);
  setOfflineQueueUser('me');
  await keepRepertoire('me', 'band-1', { songs: [song, song2] as any, setlists: [setlist] as any, savedAt: Date.now() - 3600_000 });
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

/** The row of the list that shows this title (data-waiting rows carry their state). */
const rowOf = (title: string) => {
  const el = screen.getAllByText(title).find((x) => x.closest('[data-repertoire-row]'));
  return el!.closest('[data-repertoire-row]') as HTMLElement;
};

describe('317: Repertoire with no signal', () => {
  it('Add song: the song is in the list at once, waiting to send', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Harlem Nocturne');
    fireEvent.click(screen.getAllByRole('button').filter((b) => /add song/i.test((b.textContent || '').trim()))[0]);
    fireEvent.click(await screen.findByRole('button', { name: /^Write it/ }));
    fireEvent.change(await screen.findByLabelText(/song title/i), { target: { value: 'Brooklyn Bridge Blues' } });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Add song' }).pop()!);
    });
    await screen.findByText('Brooklyn Bridge Blues');
    await waitFor(() => expect(within(rowOf('Brooklyn Bridge Blues')).getByText('Waiting to send')).toBeTruthy());
    expect(screen.queryByText(/could not add the song/i)).toBeNull();
    expect(queued().map((m) => m.type)).toEqual(['create_song']);
  }, 30000);

  it('New setlist: the editor opens, songs go in, Save keeps it waiting to send', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Harlem Nocturne');
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    await screen.findByText('Rooftop Session');
    const newBtn = screen.getAllByRole('button').filter((b) => /new setlist/i.test(b.textContent || '') || /new setlist/i.test(b.getAttribute('aria-label') || ''));
    fireEvent.click(newBtn[0]);
    fireEvent.change(await screen.findByLabelText(/setlist name/i), { target: { value: 'Asbury Park Friday' } });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: /create setlist/i }).pop()!);
    });
    expect(screen.queryByText(/could not create the setlist/i)).toBeNull();
    // The editor is open on it, its song picker with the songs kept on the phone.
    await screen.findByDisplayValue('Asbury Park Friday');
    const picked = await screen.findAllByText('Jersey Shore Shuffle');
    fireEvent.click(picked[picked.length - 1]);
    // The picker's confirm ("Add 1 song"), not the editor's own "Add songs".
    const done = screen.getAllByRole('button').filter((b) => /^(add \d+ songs?|done)\b/i.test((b.getAttribute('aria-label') || b.textContent || '').trim()));
    await act(async () => {
      fireEvent.click(done[done.length - 1]);
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button').filter((b) => /^save/i.test((b.textContent || '').trim()))[0]);
    });
    await waitFor(() => expect(screen.queryByDisplayValue('Asbury Park Friday')).toBeNull());
    expect(screen.queryByText(/could not save the setlist/i)).toBeNull();
    await waitFor(() => expect(within(rowOf('Asbury Park Friday')).getByText('Waiting to send')).toBeTruthy());
    const items = queued();
    expect(items.map((m) => m.type)).toEqual(['create_setlist']);
    expect(items[0].payload.songs.map((s: any) => s.song_id)).toEqual(['song-b']);
  }, 30000);

  it('Save setlist (an existing one): the editor closes and the new name shows, waiting to send', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Harlem Nocturne');
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    // An opened setlist is read first; the admin edits it apart (case 51).
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByDisplayValue('Rooftop Session'), { target: { value: 'Rooftop Session (late)' } });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button').filter((b) => /^save/i.test((b.textContent || '').trim()))[0]);
    });
    await waitFor(() => expect(screen.queryByDisplayValue('Rooftop Session (late)')).toBeNull());
    expect(screen.queryByText(/could not save the setlist/i)).toBeNull();
    await waitFor(() => expect(within(rowOf('Rooftop Session (late)')).getByText('Waiting to send')).toBeTruthy());
    const items = queued();
    expect(items.map((m) => m.type)).toEqual(['save_setlist']);
    expect(items[0].payload).toMatchObject({ setlistId: 'sl-a', name: 'Rooftop Session (late)' });
  }, 30000);

  it('a save that waits: the list counts its songs and their minutes, once per row', async () => {
    await saveSetlistOrQueue({ setlistId: 'sl-a', bandId: 'band-1', name: 'Rooftop Session', songs: [{ id: 'row-1', song_id: 'song-a', set_number: 1 }, { song_id: 'song-b', set_number: 1 }, { song_id: 'song-b', set_number: 1 }] });
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Harlem Nocturne');
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    // 200 + 180 + 180 seconds.
    await waitFor(() => expect(rowOf('Rooftop Session').textContent).toContain('3 songs · 9 min'));
  }, 30000);

  // Final audit H3: mine wasn't saved because the band changed it meanwhile. The setlist is there: it opens.
  it('a new setlist not saved over the band’s changes opens as the band has it', async () => {
    const payload = { setlistId: 'sl-a', bandId: 'band-1', name: 'Rooftop Session', songs: [{ song_id: 'song-b', set_number: 1 }] };
    const refused = { kind: 'repertoire', what: 'newSetlist', bandId: 'band-1', itemId: 'sl-a', title: 'Rooftop Session', words: 'x', rid: 'r-1', reason: 'changed', mutation: { type: 'create_setlist', payload } };
    localStorage.setItem('bw:live_refused:me', JSON.stringify([refused]));
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Harlem Nocturne');
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    await waitFor(() => expect(rowOf('Rooftop Session').dataset.repertoireRow).toBe('notSaved'));
    fireEvent.click(rowOf('Rooftop Session'));
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy();
  }, 30000);

  // Partner, Dec 23: Ready → Learning with no signal went back by itself, its error under the page.
  it('Back to learning: the song is Learning at once, waiting to send, and said over the page', async () => {
    const said: string[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', hear);
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByText('Harlem Nocturne'));
    const songPage = await screen.findByTestId('song-page');
    fireEvent.click(within(songPage).getByRole('button', { name: 'Options' }));
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Back to learning' }));
    });
    await waitFor(() => expect(said).toEqual(['Saved on this device, sent when you’re back online.']));
    window.removeEventListener('bw:toast', hear);
    expect(queued().map((m) => m.type)).toEqual(['edit_song']);
    expect(queued()[0].payload).toMatchObject({ songId: 'song-a', base: { status: 'ready' }, draft: { status: 'learning' } });
    await waitFor(() => expect(within(rowOf('Harlem Nocturne')).getByText('Waiting to send')).toBeTruthy());
    // Its page still opens and works: now it offers Mark as ready.
    fireEvent.click(within(screen.getByTestId('song-page')).getByRole('button', { name: 'Options' }));
    expect(await screen.findByRole('button', { name: 'Mark as ready' })).toBeTruthy();
  }, 30000);
});
