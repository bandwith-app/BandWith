// Eighth walk, B (Dec 28): adding a song with a backing track. Nothing is dropped unsaid with no signal (B1),
// the key question says the track stays (B4), the length comes from the track too (B7). All names invented.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const net = vi.hoisted(() => ({ rows: [] as Record<string, any>[], down: false }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let row: Record<string, any> | null = null;
    const run = async () => {
      if (net.down) return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
      if (table === 'songs' && row) {
        net.rows.push(row);
        return { data: { id: 's1', ...row }, error: null };
      }
      return { data: [], error: null };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'insert' || k === 'upsert' || k === 'update') return (r: any) => ((row = Array.isArray(r) ? r[0] : r), chain);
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
vi.mock('@/lib/audioLength', async (orig) => ({ ...(await orig<object>()), secondsOf: async () => 201 }));
vi.mock('@/lib/track/sound', async (orig) => ({ ...(await orig<object>()), useTrackSound: () => undefined }));

import { SongAddPage } from '../SongAddPage';
import { SongEditorPage } from '../SongEditorPage';
import { resetMoreTools } from '../EditorScreen';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { resetAddingNow } from '@/lib/services/quickAddSong';
import type { Song } from '@/lib/services/songs';
import { wantsFollowHint } from '@/lib/songNextStep';

// jsdom's File has no arrayBuffer.
Blob.prototype.arrayBuffer ??= async () => new ArrayBuffer(8);

let online = true;
const signal = (on: boolean) => {
  online = on;
  net.down = !on;
  act(() => void window.dispatchEvent(new Event(on ? 'online' : 'offline')));
};
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]') as { type: string; payload: any }[];
const fns = { onClose: vi.fn(), onSaved: vi.fn(), onKept: vi.fn(), onDone: vi.fn(), onSetStatus: vi.fn() };
const add = () => render(<SongAddPage open bandId="band-1" pane={false} songs={[]} {...fns} />);
const song = { id: 's1', band_id: 'band-1', title: 'Ferry Lights', key: 'G', status: 'learning', audio_url: 'sb://song-files/a.mp3', backing_track: true, duration_seconds: 100 } as unknown as Song;
const editor = (over: Partial<Song> = {}) => render(<SongEditorPage song={{ ...song, ...over } as Song} pane={false} liveV2 {...fns} />);
const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const pickTrack = async () => {
  fireEvent.click(screen.getByRole('button', { name: /Add a backing track|Replace the backing track/ }));
  await act(async () => {
    fireEvent.change(document.querySelector('[data-files-input]')!, { target: { files: [new File([new Uint8Array(2048)], 'ferry.mp3', { type: 'audio/mpeg' })] } });
  });
  await screen.findByText('ferry.mp3');
};
const NEEDS = 'The backing track needs a connection. Everything else can be saved now.';
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

beforeEach(() => {
  localStorage.clear();
  resetAddingNow();
  resetMoreTools();
  online = true;
  Object.assign(net, { rows: [], down: false });
  toast.mockReset();
  Object.values(fns).forEach((f) => f.mockReset());
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  setOfflineQueueUser('me');
});
afterEach(() => cleanup());

describe('B1: a backing track and no signal', () => {
  it('no signal from the start: said on the track’s own row, which opens no picker', () => {
    signal(false);
    add();
    expect(screen.getAllByText(NEEDS).length).toBeGreaterThan(0);
    expect((screen.getByRole('button', { name: /Add a backing track/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('the signal goes after the file was picked: said there, and Save asks; Wait writes nothing', async () => {
    add();
    type('Title', 'Night Ferry');
    await pickTrack();
    signal(false);
    expect(screen.getAllByText(NEEDS).length).toBeGreaterThan(0);
    await click('Save');
    await click('Wait');
    expect(queued()).toEqual([]);
    expect(fns.onKept).not.toHaveBeenCalled();
    expect(screen.getByText('ferry.mp3')).toBeTruthy();
  });

  it('save without the track: kept, no track claimed, and the message says what is missing', async () => {
    add();
    type('Title', 'Night Ferry');
    await pickTrack();
    signal(false);
    await click('Save');
    await click('Save without the track');
    await waitFor(() => expect(fns.onKept).toHaveBeenCalled());
    expect(queued()[0].payload.row.backing_track ?? false).toBe(false);
    expect(toast.mock.calls[toast.mock.calls.length - 1][0]).toContain('Without the backing track: add it when you’re back online.');
  });

  it('a song that exists: the same question, and never a bare “Saved”', async () => {
    editor({ audio_url: undefined, backing_track: false });
    await pickTrack();
    type('Title', 'Ferry Lights Home');
    signal(false);
    await click('Save');
    expect(screen.getByRole('button', { name: 'Wait' })).toBeTruthy();
    expect(queued()).toEqual([]);
    await click('Save without the track');
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[toast.mock.calls.length - 1][0]).toContain('Without the backing track');
    expect(queued().map((m) => m.type)).toEqual(['edit_song']);
    expect(queued()[0].payload.draft.backingTrack).toBe(false);
  });
});

describe('B4: the key changes and there is a backing track', () => {
  const STAYS = 'The backing track stays in G.';
  it('said under the key, with the way back', async () => {
    editor();
    expect(screen.queryByText(STAYS)).toBeNull();
    type('Key', 'A');
    expect(screen.getByText(STAYS)).toBeTruthy();
    await click('Back to G');
    expect((screen.getByLabelText('Key') as HTMLInputElement).value).toBe('G');
    expect(screen.queryByText(STAYS)).toBeNull();
  });
  it('nothing to say when the file’s key is known (it follows) or the recording isn’t played over', () => {
    editor({ track_plan: { v: 1, file: 'sb://song-files/a.mp3', key: 'G', bpm: 100, bar1: 0, from: 'audio', sections: [{ name: 'Verse', bars: 4, lines: [] }], ok: {}, segments: [] } } as never);
    type('Key', 'A');
    expect(screen.queryByText(STAYS)).toBeNull();
    cleanup();
    localStorage.clear();
    editor({ backing_track: false });
    type('Key', 'A');
    expect(screen.queryByText(STAYS)).toBeNull();
  });
});

describe('B7: the length of a song added with a backing track', () => {
  const length = () => screen.getByLabelText(/Duration|Length/) as HTMLInputElement;
  it('comes from the track', async () => {
    add();
    type('Title', 'Night Ferry');
    await pickTrack();
    await waitFor(() => expect(length().value).toBe('3:21'));
  });
  it('never over one typed by hand', async () => {
    add();
    type('Title', 'Night Ferry');
    fireEvent.change(length(), { target: { value: '4:00' } });
    await pickTrack();
    await act(async () => {});
    expect(length().value).toBe('4:00');
  });
});

describe('the next step of a new song is kept for its page', () => {
  it('words and no backing track: noted', async () => {
    add();
    type('Title', 'Night Ferry');
    fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Lyrics' }), { target: { value: 'Over the water' } });
    await click('Save');
    await waitFor(() => expect(fns.onSaved).toHaveBeenCalled());
    expect(wantsFollowHint(fns.onSaved.mock.calls[0][0].id)).toBe(true);
  });
  it('no words: nothing to follow, nothing noted', async () => {
    add();
    type('Title', 'Night Ferry');
    await click('Save');
    await waitFor(() => expect(fns.onSaved).toHaveBeenCalled());
    expect(wantsFollowHint(fns.onSaved.mock.calls[0][0].id)).toBe(false);
  });
});
