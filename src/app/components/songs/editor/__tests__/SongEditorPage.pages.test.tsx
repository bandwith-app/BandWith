// The pages of a score in the editor (336), over the real save: what stops halfway leaves the song as it was,
// nothing in storage, the pages still here, and words that say what to do.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ row: {} as Row, writes: [] as Row[], pages: null as Row | null, answer: 'saved' as 'saved' | 'conflict' | 'error', calls: [] as Row[], stored: new Set<string>(), stopAt: 0, uploads: 0, noFile: false }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let fields: Row | null = null;
    const run = async () => {
      if (table === 'song_pages') return { data: db.pages ? [db.pages] : [], error: null };
      if (table !== 'songs') return { data: [], error: null };
      if (!fields) return { data: { ...db.row }, error: null };
      db.writes.push(fields);
      db.row = { ...db.row, ...fields, updated_at: `t${db.writes.length + 1}` };
      return { data: [{ ...db.row }], error: null };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'update') return (f: Row) => ((fields = f), chain);
        return () => chain;
      },
    });
    return chain;
  };
  const storage = {
    from: (bucket: string) => ({
      upload: async (path: string) => {
        db.uploads++;
        db.stored.add(`${bucket}/${path}`);
        return { data: { path }, error: db.uploads === db.stopAt ? { message: 'Failed to fetch' } : null };
      },
      remove: async (paths: string[]) => (paths.forEach((p) => db.stored.delete(`${bucket}/${p}`)), { data: [], error: null }),
      download: async () => (db.noFile ? { data: null, error: { message: 'Failed to fetch' } } : { data: new Blob(['%PDF-'], { type: 'application/pdf' }), error: null }),
    }),
  };
  const rpc = async (fn: string, args: Row) => {
    if (fn !== 'bw_save_song_pages') return { data: null, error: null };
    db.calls.push(args);
    if (db.answer === 'error') return { data: null, error: { message: 'no' } };
    if (db.answer === 'conflict') return { data: { status: 'conflict' }, error: null };
    return { data: { status: 'saved', updated_at: 'p2', unused: [] }, error: null };
  };
  return { isDemoMode: false, supabase: { from, rpc, storage, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
const band = vi.hoisted(() => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true }));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => []) }));
vi.mock('@/lib/services/lineTimings', async (orig) => ({ ...(await orig<object>()), loadLineSync: vi.fn(async () => ({ source: null })) }));
vi.mock('@/lib/planNudge', () => ({ notePlanUse: async () => undefined }));
const flags = vi.hoisted(() => ({ pages: true }));
vi.mock('@/lib/appFlags', async (orig) => {
  const real = await orig<{ isFlagOn: (k: string) => boolean; useFlag: (k: string) => boolean }>();
  const on = (k: string) => (k === 'song_pages' ? flags.pages : real.isFlagOn(k));
  return { ...real, isFlagOn: on, useFlag: on };
});
// jsdom draws nothing: a PDF of two pages, a photo of one.
vi.mock('@/lib/pages/draw', async (orig) => ({
  ...(await orig<object>()),
  openPages: async (f: Blob) => ({ kind: 'picture', url: '', count: f.type === 'application/pdf' ? 2 : 1, w: 100, h: 140, close: () => {} }),
  lookAt: async (f: { count: number }, p: { white?: boolean }) => ({ thumb: `data:image/jpeg;base64,${p.white ? 'white' : 'asis'}`, w: 100, h: 140, ...(f.count === 1 ? { photo: true } : {}), ...(p.white ? { box: [0.1, 0.1, 0.8, 0.8] } : {}) }),
  drawPage: () => ({ canvas: Promise.resolve(null), cancel: () => {} }),
}));
vi.mock('@/lib/chatPhoto', () => ({ prepareChatPhoto: async (f: File) => f }));

import { SongEditorPage } from '../SongEditorPage';
import { resetPages } from '@/lib/pages/store';
import type { Song } from '@/lib/services/songs';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { watchSound } from '@/test/soundWatch';

const CHART = 'sb://song-files/band-1/chart/one.pdf';
const SONG: Row = { id: 'song-1', band_id: 'band-1', title: 'Ferry Lights', status: 'ready', lyrics: '# Verse\nFerry lights\n\n# Chorus\nHold the rail', chart_url: CHART, audio_url: null, chord_chart: null, line_timing: null, updated_at: 't1' };
const onDone = vi.fn();
const open = (over: Row = {}) => {
  db.row = { ...SONG, ...over };
  return render(<SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step={null} stepRev={0} onDone={onDone} onSaved={vi.fn()} onSetStatus={vi.fn(async () => true)} liveV2={false} />);
};
const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const photo = (n: number) => new File([`photo ${n}`], `page ${n}.jpg`, { type: 'image/jpeg' });
const pages = () => screen.queryAllByRole('button', { name: /^Page \d+ of \d+$/ });
const add = async (files: File[], total: number) => {
  await act(async () => {
    fireEvent.change(document.querySelector('[data-pages-input]')!, { target: { files } });
  });
  await waitFor(() => expect(pages()).toHaveLength(total));
};
const save = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  });
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(db, { writes: [], pages: null, answer: 'saved', calls: [], stopAt: 0, uploads: 0, noFile: false });
  db.stored.clear();
  resetPages();
  flags.pages = true;
  onDone.mockClear();
  setOnline(true);
  setOfflineQueueUser('me');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe('the pages of a score, in the editor', () => {
  it('opened and looked at: nothing to save', async () => {
    open();
    await waitFor(() => expect(pages()).toHaveLength(2));
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    expect(db.calls).toEqual([]);
  });
  it('on a song with no words and no chart: why they stay still, and one tap to the words', async () => {
    open({ lyrics: null });
    await waitFor(() => expect(pages()).toHaveLength(2));
    expect(screen.queryByRole('button', { name: /^Follow Play/ })).toBeNull();
    expect(screen.getByText('These pages stay still while it plays. They can follow the music once the song has its words or a chart.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add lyrics & chords' }));
    expect(screen.getByRole('tab', { name: 'Lyrics & chords' }).getAttribute('aria-selected')).toBe('true');
    cleanup();
    open();
    // It opens on the part used last (the words): the pages are in Details.
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    await screen.findByRole('button', { name: /^Follow Play/ });
    expect(screen.queryByText(/^These pages stay still/)).toBeNull();
  });
  it('the score that doesn’t open is asked for again with a tap', async () => {
    db.noFile = true;
    open({ chart_url: 'sb://song-files/band-1/chart/two.pdf' });
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText('Could not open the score.')).toBeInTheDocument();
    fireEvent.click(again);
    // Still no file: the same button is there, with its focus.
    await waitFor(() => expect(screen.getByText('Could not open the score.')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Try again' })).toBe(again);
    db.noFile = false;
    fireEvent.click(again);
    await waitFor(() => expect(pages()).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
  it('photos added after the PDF are saved beside the song, whose first file stays the same', async () => {
    open();
    await waitFor(() => expect(pages()).toHaveLength(2));
    await add([photo(1), photo(2)], 4);
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes).toEqual([]);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]).toMatchObject({ p_chart_ref: CHART, p_seen: null });
    expect(db.calls[0].p_pages.map((p: Row) => (p.file ? 'photo' : p.n))).toEqual([1, 2, 'photo', 'photo']);
    expect([...db.stored].sort()).toEqual(db.calls[0].p_files.map((f: Row) => `song-pages/${f.path}`).sort());
  });
  it('a photo gets whiter paper, kept with the page, and goes back as it was taken; a PDF’s page has no such thing', async () => {
    open();
    await waitFor(() => expect(pages()).toHaveLength(2));
    await add([photo(1)], 3);
    await waitFor(() => expect(pages()[2].querySelector('img')).not.toBeNull());
    fireEvent.click(pages()[0]);
    const turn = await screen.findByRole('button', { name: 'Turn right' });
    // As light or dark as the editor it opens from.
    expect(turn.closest('[role=dialog]')!.className).toContain('bg-background');
    expect(screen.queryByRole('button', { name: /^Whiter paper/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(pages()[2]);
    fireEvent.click(await screen.findByRole('button', { name: /^Whiter paper/ }));
    await waitFor(() => expect(pages()[2].querySelector('img')!.src).toContain('white'));
    fireEvent.click(pages()[2]);
    fireEvent.click(await screen.findByRole('button', { name: /^Photo as taken/ }));
    await waitFor(() => expect(pages()[2].querySelector('img')!.src).toContain('asis'));
    fireEvent.click(pages()[2]);
    fireEvent.click(await screen.findByRole('button', { name: /^Whiter paper/ }));
    await waitFor(() => expect(pages()[2].querySelector('img')!.src).toContain('white'));
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.calls[0].p_pages[2]).toMatchObject({ white: true, box: [0.1, 0.1, 0.8, 0.8] });
    expect(db.calls[0].p_pages[0].white).toBeUndefined();
  });
  it('a page dragged onto another’s place takes it', async () => {
    db.pages = { song_id: 'song-1', band_id: 'band-1', chart_ref: CHART, files: [], pages: ['a', 'b', 'c'].map((id, i) => ({ id, n: i + 1, w: 1, h: 1 })), starts: [], updated_at: 'p1' };
    open();
    await waitFor(() => expect(pages()).toHaveLength(3));
    // jsdom lays nothing out: three pages side by side.
    const at = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const id = this.getAttribute('data-page-at') ?? this.querySelector('[data-page-at]')?.getAttribute('data-page-at');
      return new DOMRect(id ? 'abc'.indexOf(id) * 100 : 0, 0, 88, 116);
    });
    try {
      const first = pages()[0];
      fireEvent.mouseDown(first, { button: 0, clientX: 40, clientY: 50 });
      await act(async () => void fireEvent.mouseMove(document, { clientX: 60, clientY: 50 }));
      await act(async () => void fireEvent.mouseMove(document, { clientX: 245, clientY: 50 }));
      await act(async () => new Promise((r) => setTimeout(r, 50)));
      await act(async () => void fireEvent.mouseUp(document, { clientX: 245, clientY: 50 }));
      // The click that ends a drag opens nothing.
      fireEvent.click(first);
    } finally {
      at.mockRestore();
    }
    expect(pages().map((p) => p.getAttribute('data-page'))).toEqual(['b', 'c', 'a']);
    expect(screen.queryByRole('button', { name: 'Turn right' })).toBeNull();
  });
  it('an upload that stops halfway leaves nothing behind, changes nothing and says what to do', async () => {
    db.stopAt = 2;
    open();
    await waitFor(() => expect(pages()).toHaveLength(2));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Ferry Lights (slow)' } });
    await add([photo(1), photo(2), photo(3)], 5);
    await save();
    expect(await screen.findByText(/The connection stopped at file 2 of 3\. Nothing was changed, your pages are still here/)).toBeTruthy();
    expect([...db.stored]).toEqual([]);
    expect([db.writes, db.calls]).toEqual([[], []]);
    expect(onDone).not.toHaveBeenCalled();
    // Still there: Save again is all there is to do.
    expect(pages()).toHaveLength(5);
    db.stopAt = 0;
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row.title).toBe('Ferry Lights (slow)');
    expect(db.stored.size).toBe(3);
  });
  it('changed by someone else meanwhile: said, mine kept, and Save again puts mine there', async () => {
    db.pages = { song_id: 'song-1', band_id: 'band-1', chart_ref: CHART, files: [], pages: [{ id: '2', n: 2, w: 1, h: 1 }, { id: '1', n: 1, w: 1, h: 1 }], starts: [], updated_at: 'p1' };
    open();
    await waitFor(() => expect(pages()).toHaveLength(2));
    await add([photo(1)], 3);
    db.answer = 'conflict';
    db.pages = { ...db.pages, updated_at: 'p9' };
    await save();
    expect(await screen.findByText(/Someone changed the pages of this song meanwhile/)).toBeTruthy();
    expect([...db.stored]).toEqual([]);
    expect(pages()).toHaveLength(3);
    db.answer = 'saved';
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.calls.map((c) => c.p_seen)).toEqual(['p1', 'p9']);
  });
  it('changed by someone who took out a photo I still have: the page is named, and Save again works with the rest', async () => {
    const [X, Y] = ['x', 'y'].map((n) => ({ path: `band-1/song-1/${n}.jpg`, name: `${n}.jpg` }));
    const page = (id: string, file?: string) => ({ id, n: 1, w: 1, h: 1, ...(file ? { file } : {}) });
    db.pages = { song_id: 'song-1', band_id: 'band-1', chart_ref: CHART, files: [X, Y], pages: [page('1'), page('px', X.path), page('py', Y.path)], starts: [], updated_at: 'p1' };
    open();
    await waitFor(() => expect(pages()).toHaveLength(3));
    await add([photo(1)], 4);
    db.answer = 'conflict';
    db.pages = { ...db.pages, files: [Y], pages: [page('1'), page('py', Y.path)], updated_at: 'p9' };
    await save();
    expect(await screen.findByText(/deleted your page 2\. Save again to keep the rest of yours/)).toBeTruthy();
    expect(pages()).toHaveLength(3);
    db.answer = 'saved';
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const sent = db.calls[db.calls.length - 1] as { p_seen: string; p_files: { path: string }[] };
    expect(sent.p_seen).toBe('p9');
    expect(sent.p_files.map((f) => f.path)).not.toContain(X.path);
    expect(sent.p_files).toHaveLength(2);
  });
  it('with no signal the pages stay here and it says so; the song is not queued without them', async () => {
    open();
    await waitFor(() => expect(pages()).toHaveLength(2));
    fireEvent.click(pages()[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Move after' }));
    setOnline(false);
    await save();
    expect(await screen.findByText(/You’re offline\. The pages need a connection/)).toBeTruthy();
    expect(db.calls).toEqual([]);
    expect(JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]')).toEqual([]);
  });
  it('a page is turned, moved, taken out; the last one takes the score with it', async () => {
    open();
    await waitFor(() => expect(pages()).toHaveLength(2));
    const act1 = async (page: number, name: string) => {
      fireEvent.click(pages()[page]);
      const sheet = await screen.findByRole('dialog', { name: /^Page \d of \d$/ });
      fireEvent.click(within(sheet).getByRole('button', { name }));
    };
    await act1(0, 'Remove page');
    await waitFor(() => expect(pages()).toHaveLength(1));
    await act1(0, 'Remove page');
    await waitFor(() => expect(screen.getByText('PDF or photos · max 20 MB each')).toBeTruthy());
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row.chart_url).toBeNull();
    expect(db.calls).toEqual([]);
  });
  const SLOW = { timeout: 12_000 };
  it('more than a song holds: none comes in, and it says so', async () => {
    open();
    await waitFor(() => expect(pages()).toHaveLength(2), SLOW);
    await act(async () => {
      fireEvent.change(document.querySelector('[data-pages-input]')!, { target: { files: Array.from({ length: 39 }, (_, i) => photo(i)) } });
    });
    // Every file is read before it is counted: on a busy machine that is longer than a second.
    expect(await screen.findByText('A song holds 40 pages. Take some out, or add fewer.', {}, SLOW)).toBeTruthy();
    expect(pages()).toHaveLength(2);
  }, 30_000);
  it('on a server without 336 the score is one file, as before', async () => {
    flags.pages = false;
    open();
    expect(screen.queryByText('Add pages')).toBeNull();
    expect(screen.getByRole('button', { name: 'Replace the score' })).toBeTruthy();
  });
});

describe('a song being edited, on Android', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('plays nothing', async () => {
    const heard = watchSound();
    open({ audio_url: 'https://example.com/ferry.mp3' });
    await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
    expect(heard).toEqual([]);
  });
});
