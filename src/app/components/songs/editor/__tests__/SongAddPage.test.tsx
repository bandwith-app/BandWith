import { runGuarded } from '@/lib/unsavedGuard';
// Add song on the editor's screen (song_page_v2, Repertoire 2.0 block 3): the title is enough, the
// song the band has is said and never blocks, what is typed survives closing, no signal waits.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const net = vi.hoisted(() => ({ rows: [] as Record<string, any>[], down: false, hold: null as null | Promise<void> }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let row: Record<string, any> | null = null;
    const run = async () => {
      if (net.hold && row) await net.hold;
      if (net.down) return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
      if (table === 'songs' && row) {
        net.rows.push(row);
        return { data: { id: `new-${net.rows.length}`, ...row }, error: null };
      }
      return { data: [], error: null };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'insert' || k === 'upsert') return (r: any) => ((row = Array.isArray(r) ? r[0] : r), chain);
        return () => chain;
      },
    });
    return chain;
  };
  const user = { id: 'me', email: 'me@example.com' };
  return {
    isDemoMode: false,
    supabase: { from, rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: { user } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user } }),
    getSessionOfflineSafe: async () => ({ session: { user }, offline: true }),
  };
});
const auth = vi.hoisted(() => ({ user: { id: 'me', email: 'me@example.com' }, profile: null }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth, useOptionalAuth: () => auth }));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => ({ selectedBand: { id: 'band-1' }, isAdmin: true }), useOptionalBand: () => null }));
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: toast }));

import { SongAddPage, type SongAddPageProps } from '../SongAddPage';
import { resetMoreTools } from '../EditorScreen';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { resetAddingNow } from '@/lib/services/quickAddSong';

const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]') as { type: string; payload: any }[];
const songs = [{ id: 'a', title: 'Paper Boats', artist: 'June Calloway' }];
const fns = { onClose: vi.fn(), onSaved: vi.fn(), onKept: vi.fn(), onOpenSong: vi.fn(), onSavedMany: vi.fn() };
const open = (over: Partial<SongAddPageProps> = {}) => render(<SongAddPage open bandId="band-1" pane={false} songs={songs} {...fns} {...over} />);
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const save = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  });
};
const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close the editor' }));

beforeEach(() => {
  localStorage.clear();
  resetAddingNow();
  resetMoreTools();
  Object.assign(net, { rows: [], down: false, hold: null });
  toast.mockReset();
  Object.values(fns).forEach((f) => f.mockReset());
  setOnline(true);
  setOfflineQueueUser('me');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe('Add song', () => {
  it('a title alone is enough: the song is Learning, with nothing made up', async () => {
    open();
    type('Title', 'Night Ferry');
    await save();
    await waitFor(() => expect(fns.onSaved).toHaveBeenCalledTimes(1));
    expect(net.rows).toHaveLength(1);
    expect(net.rows[0]).toMatchObject({ title: 'Night Ferry', band_id: 'band-1', status: 'learning' });
    for (const k of ['key', 'bpm', 'lyrics', 'notes', 'genre', 'time_signature', 'audio_url', 'chart_url', 'youtube_url']) expect(net.rows[0][k] ?? null, k).toBeNull();
    expect(toast).toHaveBeenCalledWith('“Night Ferry” added.', 'success');
  });

  it('no title: Save says what is missing, and writes nothing', async () => {
    open();
    await save();
    expect(screen.getByText('A song needs a title.')).toBeTruthy();
    expect(net.rows).toEqual([]);
  });

  it('everything Details can say goes with it', async () => {
    open();
    type('Title', 'Night Ferry');
    type('Artist', 'Nora Whitfield');
    type('BPM', '104');
    fireEvent.change(screen.getByRole('textbox', { name: 'Band note' }), { target: { value: 'Capo 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'YouTube' }));
    type('YouTube video', 'https://youtu.be/abc123');
    fireEvent.change(screen.getByRole('combobox', { name: 'Time signature' }), { target: { value: '3/4' } });
    fireEvent.click(screen.getByRole('button', { name: '2 bars' }));
    await save();
    await waitFor(() => expect(fns.onSaved).toHaveBeenCalled());
    expect(net.rows[0]).toMatchObject({ artist: 'Nora Whitfield', bpm: 104, notes: 'Capo 2', youtube_url: 'https://youtu.be/abc123', time_signature: '3/4', count_in_bars: 2 });
  });

  it('a sign on a word goes with it; on its chart it is written beside the chart too, for the day an older app writes the chart over', async () => {
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const write = () => {
      open();
      type('Title', 'River Lamps');
      fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
      const box = screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
      act(() => box.focus());
      fireEvent.change(box, { target: { value: '[Verse 1]\n[C]The river [F]keeps' } });
      const i = box.value.indexOf('river') + 1;
      act(() => box.setSelectionRange(i, i));
      fireEvent(document, new Event('selectionchange'));
      press('Chord');
      press('Signs');
      press('Stop');
      press('Done');
      act(() => box.blur());
    };
    write();
    await save();
    await waitFor(() => expect(net.rows).toHaveLength(1));
    expect(net.rows[0].band_marks).toEqual({ signs: [expect.objectContaining({ w: 'river', t: 'Stop' })] });
    cleanup();
    write();
    fireEvent.click(screen.getByRole('tab', { name: 'Chart' }));
    press('From the chords on the words');
    await save();
    await waitFor(() => expect(net.rows).toHaveLength(2));
    expect(net.rows[1].band_marks).toEqual({ bars: [expect.objectContaining({ s: 'verse 1', cue: 'Stop' })] });
  });

  it('the band has it already: said, opened in one tap with nothing kept, never blocking', async () => {
    open();
    type('Title', 'paper  boats');
    expect(screen.getByText('The band already has Paper Boats, by June Calloway.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    expect(fns.onOpenSong).toHaveBeenCalledWith(songs[0]);
    cleanup();
    open();
    expect(field('Title').value).toBe('');
    type('Title', 'Paper Boats');
    await save();
    await waitFor(() => expect(net.rows).toHaveLength(1));
  });

  it('the list’s search is the title; closing it then has nothing to keep', () => {
    open({ initialTitle: 'Harlem Lights' });
    expect(field('Title').value).toBe('Harlem Lights');
    close();
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it('closed before adding: kept, said, and back at the next opening', async () => {
    open();
    type('Title', 'Night Ferry');
    type('Artist', 'Nora Whitfield');
    close();
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    // Said as the page goes.
    cleanup();
    await waitFor(() => expect(toast.mock.calls[0]?.[0]).toMatch(/^Not added yet.*Add song brings it back/));
    open();
    expect(field('Artist').value).toBe('Nora Whitfield');
    expect(screen.getByText('The song you were adding is back.')).toBeTruthy();
    await save();
    await waitFor(() => expect(fns.onSaved).toHaveBeenCalled());
    cleanup();
    open();
    expect(field('Title').value).toBe('');
  });

  // Walk A12: the side bar and Escape asked "Discard this song?" while the X kept it.
  it('a move elsewhere keeps it too: no question, the page closes and the move goes on', () => {
    open();
    type('Title', 'Night Ferry');
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(screen.queryByText('Discard this song?')).toBeNull();
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('typed in 1.1.0 and not added before the update: back here with every field, once', async () => {
    const typed = {
      title: 'Night Ferry', artist: 'Nora Whitfield', key: 'Dm', bpm: '96', duration: 214, genre: 'Soul', status: 'ready', lyrics: '[Verse]\nOver the [Dm]water',
      link: 'https://youtu.be/abc123', chart: null, picked: null, lineTimes: null, fileLost: false, from: '',
    };
    const old = 'bw:form-draft:v1:song-add:me:band-1:11111111-1111-4111-8111-111111111111';
    localStorage.setItem(old, JSON.stringify({ value: typed, savedAt: new Date().toISOString() }));
    open();
    expect(field('Title').value).toBe('Night Ferry');
    expect(field('Artist').value).toBe('Nora Whitfield');
    expect(screen.getByText('The song you were adding is back.')).toBeTruthy();
    // It goes on as this page's own: closed and opened again it is there, and not twice.
    expect(localStorage.getItem(old)).toBeNull();
    cleanup();
    open();
    expect(field('Title').value).toBe('Night Ferry');
    await save();
    await waitFor(() => expect(fns.onSaved).toHaveBeenCalled());
    expect(net.rows[0]).toMatchObject({ title: 'Night Ferry', artist: 'Nora Whitfield', key: 'Dm', bpm: 96, duration_seconds: 214, genre: 'Soul', status: 'ready', youtube_url: 'https://youtu.be/abc123' });
    expect(net.rows[0].lyrics).toContain('Over the [Dm]water');
    cleanup();
    open();
    expect(field('Title').value).toBe('');
  });

  it('no signal: waits on the phone with every field', async () => {
    setOnline(false);
    net.down = true;
    open();
    type('Title', 'Night Ferry');
    fireEvent.change(screen.getByRole('textbox', { name: 'Band note' }), { target: { value: 'Capo 2' } });
    await save();
    await waitFor(() => expect(fns.onKept).toHaveBeenCalledTimes(1));
    expect(queued().map((m) => m.type)).toEqual(['create_song']);
    expect(queued()[0].payload.row).toMatchObject({ title: 'Night Ferry', notes: 'Capo 2', status: 'learning' });
  });

  it('closed while it is being sent: it goes on, and says how it ended', async () => {
    let answer = () => {};
    net.hold = new Promise<void>((r) => (answer = r));
    const view = open();
    type('Title', 'Night Ferry');
    await save();
    close();
    expect(fns.onClose).toHaveBeenCalled();
    view.unmount();
    await act(async () => answer());
    await waitFor(() => expect(fns.onKept).toHaveBeenCalledWith(expect.objectContaining({ title: 'Night Ferry' }), { late: true }));
    cleanup();
    open();
    expect(field('Title').value).toBe('');
  });

  it('several songs from iReal Pro is one tap away', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /iReal Pro/ }));
    expect(screen.getAllByText('Several songs from iReal Pro').length).toBeGreaterThan(0);
  });
});
