// Whose song it is, an input of the editor and of Add song: a private song ("Only you") never names
// a band, and what is asked, uploaded and saved goes to the song's own band, whichever one is open.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ row: null as Row | null, asked: [] as string[], inserted: [] as Row[], before: null as null | (() => void) }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const eqs: [string, unknown][] = [];
    let fields: Row | null = null;
    let added: Row | null = null;
    const run = async () => {
      if (table !== 'songs') return { data: [], error: null };
      if (added) {
        db.inserted.push(added);
        return { data: { id: 'new-1', ...added }, error: null };
      }
      for (const [k, v] of eqs) if (k === 'band_id') db.asked.push(String(v));
      if (!fields) return { data: eqs.some(([k]) => k === 'id') && db.row ? { ...db.row } : [], error: null };
      const go = db.before;
      db.before = null;
      go?.();
      if (!db.row || eqs.some(([k, v]) => (db.row![k] ?? null) !== v)) return { data: [], error: null };
      db.row = { ...db.row, ...fields, updated_at: 't9' };
      return { data: [{ ...db.row }], error: null };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'update') return (f: Row) => ((fields = f), chain);
        if (k === 'insert' || k === 'upsert') return (r: any) => ((added = Array.isArray(r) ? r[0] : r), chain);
        if (k === 'eq' || k === 'is') return (c: string, v: unknown) => (eqs.push([c, v]), chain);
        return () => chain;
      },
    });
    return chain;
  };
  const user = { id: 'me' };
  return {
    isDemoMode: false,
    supabase: { from, rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: { user } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user } }),
    getSessionOfflineSafe: async () => ({ session: { user }, offline: false }),
  };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, profile: null }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/liveV2', async (orig) => ({ ...(await orig<object>()), useLiveV2: () => true }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/notifications', async (orig) => ({ ...(await orig<object>()), notifySongAdded: vi.fn() }));
const genres = vi.hoisted(() => vi.fn(async (_band: string) => [{ genre: 'Soul' }]));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: genres }));
const upload = vi.hoisted(() => vi.fn(async (_band: string, _f: File) => ({ ref: 'sb://song-files/x/audio/a.mp3', kind: 'audio', error: null })));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), uploadSongFile: upload, removeSongFiles: vi.fn(async () => ({ error: null })) }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: toast }));

import BandContext from '@/lib/BandContext';
import { resetAddingNow } from '@/lib/services/quickAddSong';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import type { Song } from '@/lib/services/songs';
import { useBand } from '@/lib/BandContext';
import { SongBand } from '../../SongBand';
import { resetMoreTools } from '../EditorScreen';
import { SongAddPage } from '../SongAddPage';
import { SongEditorPage } from '../SongEditorPage';

// The live windows load on demand, and the suites share the machine.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8_000 });

const person = (user_id: string, name: string, role = 'member') => ({ user_id, role, is_active: true, stage_name: null, instrument: null, profile: { full_name: name } });
const OPEN = { id: 'open-band', name: 'Harbor Kids', members: [person('me', 'Leo M.', 'member'), person('theo', 'Wrong Theo')] };
const OTHER = { id: 'other-band', name: 'Velvet Static', members: [person('me', 'Leo M.', 'admin'), person('theo', 'Marta C.')] };
const ctx = (selected: any = OPEN) => ({ bands: [OPEN, OTHER], selectedBand: selected, isAdmin: false, currentMemberRole: 'member', loading: false, error: null, selectBand: vi.fn(), refreshBands: vi.fn(), refreshMembers: vi.fn() }) as any;
const SONG: Row = {
  id: 'song-1', band_id: 'other-band', title: 'Night Ferry', artist: 'June Calloway', key: 'G', bpm: 96, time_signature: '4/4', count_in_bars: 1, duration_seconds: 200, status: 'learning', priority: 'normal',
  lyrics: '# Verse\n[G]Lights on the [D]bridge\n# Chorus\nHold the rail', notes: 'Slow', genre: 'Soul', audio_url: 'sb://song-files/other-band/audio/a.mp3', chart_url: 'sb://song-files/other-band/chart/a.pdf', backing_track: true, updated_at: 't1',
};
const editor = (over: Row, mine: boolean, selected?: any) => {
  db.row = { ...SONG, ...over };
  const ui = (sel: any) => (
    <BandContext.Provider value={ctx(sel)}>
      <SongEditorPage song={db.row as unknown as Song} mine={mine} pane={false} step={null} stepRev={0} onDone={vi.fn()} onSaved={vi.fn()} onSetStatus={vi.fn()} liveV2 />
    </BandContext.Provider>
  );
  const r = render(ui(selected ?? OPEN));
  return { ...r, openBand: (sel: any) => r.rerender(ui(sel)) };
};
const add = (over: Partial<React.ComponentProps<typeof SongAddPage>> = {}) =>
  render(
    <BandContext.Provider value={ctx()}>
      <SongAddPage open bandId="my-space" mine pane={false} songs={[]} onClose={vi.fn()} onSaved={vi.fn()} onKept={vi.fn()} onOpenSong={vi.fn()} onSavedMany={vi.fn()} {...over} />
    </BandContext.Provider>,
  );
const press = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name }).slice(-1)[0]);
  });
};
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
/** All the page says: what is seen, what a screen reader says, the hints in the fields. */
const said = () =>
  [document.body.textContent ?? '', ...[...document.body.querySelectorAll('[aria-label],[placeholder],[title]')].flatMap((e) => ['aria-label', 'placeholder', 'title'].map((a) => e.getAttribute(a) ?? ''))].join(' · ');
const noBand = () => expect(said().match(/.{0,40}\b(band|bandmates?|everyone)\b.{0,40}/gi) ?? []).toEqual([]);

beforeEach(() => {
  localStorage.clear();
  resetMoreTools();
  resetAddingNow();
  setOfflineQueueUser('me');
  Object.assign(db, { row: null, asked: [], inserted: [], before: null });
  for (const f of [genres, upload, toast]) f.mockClear();
});
afterEach(cleanup);

describe('a private song', () => {
  const mine = { band_id: 'my-space' };

  it('says "Only you", and no part of the editor names a band', async () => {
    editor(mine, true);
    expect(screen.getByTestId('song-editor').querySelector('[data-editor-head]')!.textContent).toContain('Only you');
    await press(/^More tools/);
    await press(/^Tempo & track/);
    noBand();
    for (const w of [/^Tempo changes/, /^Lyrics timing/, /^Song parts on the recording/]) {
      await waitFor(() => expect((screen.getByRole('button', { name: w }) as HTMLButtonElement).disabled).toBe(false));
      await press(w);
      const sheet = await screen.findByRole('dialog', {}, { timeout: 4000 });
      noBand();
      await act(async () => void fireEvent.click(within(sheet).getAllByRole('button', { name: /^(Close|Cancel)/ })[0]));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
    tab('Lyrics & chords');
    noBand();
    await press(/^Import/);
    noBand();
  });

  it('with no files, words or chart: still none', async () => {
    editor({ ...mine, audio_url: null, chart_url: null, lyrics: null, notes: null, genre: null }, true);
    await press(/^More tools/);
    await press(/^Tempo & track/);
    noBand();
    tab('Lyrics & chords');
    noBand();
  });

  it('closed with changes, and saved: neither names the band', async () => {
    editor(mine, true);
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'June' } });
    await press('Close the editor');
    expect(toast.mock.calls[0][0]).toMatch(/^Not saved yet\./);
    await press('Save');
    await waitFor(() => expect(db.row!.artist).toBe('June'));
    expect(toast.mock.calls.map((c) => c[0]).join(' ')).not.toMatch(/\bband\b/i);
  });

  it('changed on my other device meanwhile: it says so, not "someone"', async () => {
    editor(mine, true);
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'June' } });
    db.before = () => void (db.row = { ...db.row, artist: 'J. Calloway', updated_at: 't2' });
    await press('Save');
    expect(await screen.findByText('You changed this song on another device')).toBeTruthy();
    noBand();
    fireEvent.click(await screen.findByRole('button', { name: 'Use the other one' }));
    await waitFor(() => expect(db.row!.artist).toBe('J. Calloway'));
  });

  it('Add song: "Only you", what I already have, and it goes to my own space', async () => {
    add({ songs: [{ id: 'a', title: 'Paper Boats', artist: 'June Calloway', band_id: 'my-space' }] });
    expect(screen.getByTestId('song-editor').querySelector('[data-editor-head]')!.textContent).toContain('Only you');
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'paper boats' } });
    expect(await screen.findByText(/^You already have Paper Boats/)).toBeTruthy();
    noBand();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Night Ferry' } });
    await press('Save');
    await waitFor(() => expect(db.inserted).toHaveLength(1));
    expect(db.inserted[0].band_id).toBe('my-space');
    expect(new Set(db.asked)).toEqual(new Set(['my-space']));
  });
});

describe('the song’s own band, not the one open', () => {
  it('genres, the file and the names come from it', async () => {
    const { container } = editor({ audio_url: null }, false);
    expect(genres.mock.calls.every(([b]) => b === 'other-band')).toBe(true);
    expect(genres).toHaveBeenCalled();
    await press('Recording');
    await act(async () => {
      fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File([new Uint8Array(64)], 'take.mp3', { type: 'audio/mpeg' })] } });
    });
    await screen.findByText('take.mp3');
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'June' } });
    db.before = () => void (db.row = { ...db.row, artist: 'J. Calloway', updated_at: 't2', updated_by: 'theo' });
    await press('Save');
    await waitFor(() => expect(upload).toHaveBeenCalled());
    expect(upload.mock.calls.every(([b]) => b === 'other-band')).toBe(true);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).queryByText(/Wrong Theo/)).toBeNull();
  });

  it('another band opened in the app while editing: the work stays', () => {
    const { openBand } = editor({}, false);
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'June' } });
    openBand(OTHER);
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('June');
    openBand(OPEN);
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('June');
  });

  it('inside it, "the band", its members and who is an admin are the song’s', () => {
    const Show = () => {
      const b = useBand();
      return <p data-testid="b">{[b.selectedBand?.id, b.selectedBand?.members.length, b.isAdmin].join(' ')}</p>;
    };
    const at = (bandId: string, mine = false) => {
      cleanup();
      render(<BandContext.Provider value={ctx()}><SongBand bandId={bandId} mine={mine}><Show /></SongBand></BandContext.Provider>);
      return screen.getByTestId('b').textContent;
    };
    expect(at('open-band')).toBe('open-band 2 false');
    expect(at('other-band')).toBe('other-band 2 true');
    expect(at('my-space', true)).toBe('my-space 0 true');
    // A band I can't see: nobody's names, and no rights.
    expect(at('gone')).toBe('gone 0 false');
  });

  it('Add song: a song of another band isn’t "already there", and it is added where it was asked', async () => {
    add({ mine: false, bandId: 'other-band', songs: [{ id: 'a', title: 'Paper Boats', artist: null, band_id: 'open-band' } as never] });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Paper Boats' } });
    expect(screen.queryByText(/already has/)).toBeNull();
    expect(screen.getByTestId('song-editor').textContent).toContain('New, for the band');
    await press('Save');
    await waitFor(() => expect(db.inserted).toHaveLength(1));
    expect(db.inserted[0].band_id).toBe('other-band');
    expect(new Set(db.asked)).toEqual(new Set(['other-band']));
  });
});
