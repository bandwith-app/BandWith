// The new editor (song_page_v2, Repertoire 2.0 block 3) over the real save, the real offline
// queue and one stored row: what is opened and not changed stays byte for byte as it was.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ row: null as Row | null, writes: [] as Row[], net: 'ok' as 'ok' | 'down', before: null as null | (() => void) }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const eqs: [string, unknown][] = [];
    let fields: Row | null = null;
    const run = async () => {
      if (db.net === 'down') return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
      if (table !== 'songs') return { data: [], error: null };
      if (!fields) return { data: db.row ? { ...db.row } : null, error: null };
      const go = db.before;
      db.before = null;
      go?.();
      if (!db.row || eqs.some(([k, v]) => (db.row![k] ?? null) !== v)) return { data: [], error: null };
      db.writes.push(fields);
      db.row = { ...db.row, ...fields, updated_at: `t${db.writes.length + 1}` };
      return { data: [{ ...db.row }], error: null };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'update') return (f: Row) => ((fields = f), chain);
        if (k === 'eq' || k === 'is') return (c: string, v: unknown) => (eqs.push([c, v]), chain);
        return () => chain;
      },
    });
    return chain;
  };
  return {
    isDemoMode: false,
    supabase: { from, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});
const band = vi.hoisted(() => ({
  selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'marta', is_active: true, stage_name: null, profile: { full_name: 'Marta C.' } }] },
  isAdmin: true,
}));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => [{ genre: 'Soul' }]) }));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), removeSongFiles: vi.fn(async () => ({ error: null })) }));
vi.mock('@/lib/services/lineTimings', async (orig) => ({ ...(await orig<object>()), loadLineSync: vi.fn(async () => ({ source: null })) }));
const toast = vi.hoisted(() => vi.fn((..._: unknown[]) => 'kept-note'));
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: toast }));

import { SongEditorPage } from '../SongEditorPage';
import { resetMoreTools } from '../EditorScreen';
import type { Song } from '@/lib/services/songs';
import type { SongStep } from '@/lib/songEdit';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const chart = { v: 1, source: 'ireal', title: 'Brooklyn Nights', key: 'G', time: '4/4', sections: [{ name: 'A', bars: [{ chords: ['G'] }, { chords: ['Em7', 'D'] }] }] };
const SONG: Row = {
  id: 'song-1', band_id: 'band-1', title: 'Brooklyn Nights', artist: 'Velvet Static', key: 'Bb', bpm: 96, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0,
  duration_seconds: 214, status: 'ready', priority: 'normal', lyrics: '# Verse 1\n[Bb]Lights on the [F]bridge', notes: 'Watch the ending\nChords: https://tabs.example.com/brooklyn',
  genre: 'Soul', audio_url: null, chart_url: null, youtube_url: null, spotify_id: null, chord_chart: null, line_timing: null, updated_at: 't1',
};
const onDone = vi.fn();
const onSaved = vi.fn();
const onSetStatus = vi.fn(async () => true);
const open = (over: Row = {}, step: SongStep | null = null) => {
  db.row = { ...SONG, ...over };
  return render(<SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step={step} stepRev={0} onDone={onDone} onSaved={onSaved} onSetStatus={onSetStatus} liveV2={false} />);
};
const save = () => screen.getByRole('button', { name: 'Save' });
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pressSave = async () => {
  await act(async () => {
    fireEvent.click(save());
  });
};
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]') as { type: string; payload: any }[];

beforeEach(() => {
  localStorage.clear();
  resetMoreTools();
  Object.assign(db, { row: null, writes: [], net: 'ok', before: null });
  for (const f of [onDone, onSaved, onSetStatus, toast]) f.mockClear();
  setOnline(true);
  setOfflineQueueUser('me');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

/** Songs as bands really have them: old formats, stray spaces, signs, line ends. */
const STORED: [string, Row][] = [
  ['inline chords and sections', {}],
  ['chords on their own line', { lyrics: 'Am        G\nHello from the river\n\n\n' }],
  ['lyrics from an old JSON import', { lyrics: JSON.stringify([{ title: 'Verse 1', lines: [{ text: 'Down on Canal', chords: [] }] }]) }],
  ['Windows line ends, tabs, double and no-break spaces', { lyrics: '# Verse\r\n  Two  spaces\there \u00a0\r\n[C]end  \r\n' }],
  ['voices, chord rows, a lone bracket', { lyrics: '{bv}Ooh [Am]ooh{/bv}\n♪ [Am] | [G]\nwhat [is this\n' }],
  ['decomposed accents and smart quotes', { title: 'Cafe\u0301 “Noir” ', lyrics: 'Cafe\u0301 ’til dawn' }],
  ['no words, a chart', { lyrics: null, chord_chart: chart, time_signature: null }],
  ['notes with their own spacing', { notes: '  Capo 2 \n\n Chords: https://tabs.example.com/x \n' }],
  ['several genres, an odd key and tempo', { genre: 'soul,  Funk ,R&B', key: 'H', bpm: 187.5, duration_seconds: null, count_in_bars: 2, pickup_beats: 1, backing_track: true }],
  ['links instead of files', { audio_url: 'https://drive.example.com/demo ', chart_url: 'http://old.example.com/a.pdf', youtube_url: 'http://youtu.be/abc', spotify_id: '4uLU6hMCjMI75M1A2tKUQC' }],
  ['times set on the lines', { line_timing: { v: 1, hash: 'x', lines: [1, 2] } }],
  ['everything missing', { artist: null, key: null, bpm: null, lyrics: null, notes: null, genre: null, time_signature: null, count_in_bars: null, pickup_beats: null, duration_seconds: null }],
];

describe('opened and not changed', () => {
  it.each(STORED)('%s: every part looked at, Save has nothing to write', async (_n, over) => {
    open(over);
    const before = JSON.stringify(db.row);
    fireEvent.click(screen.getByRole('button', { name: /^More tools/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Tempo & track/ }));
    tab('Lyrics & chords');
    if (over.chord_chart) tab('Chart');
    tab('Details');
    expect(save().getAttribute('aria-disabled')).toBe('true');
    await pressSave();
    expect(db.writes).toEqual([]);
    expect(JSON.stringify(db.row)).toBe(before);
    fireEvent.click(screen.getByRole('button', { name: 'Close the editor' }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
    expect(localStorage.getItem('bw:form-draft:v1:song-editor:me:song-1')).toBeNull();
  });

  it.each(STORED)('%s: the words walked through, a chord’s keys opened and closed, nothing is written', async (_n, over) => {
    open(over, 'words');
    const before = JSON.stringify(db.row);
    const box = screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
    act(() => box.focus());
    for (const at of [0, Math.floor(box.value.length / 2), box.value.length]) {
      box.setSelectionRange(at, at);
      fireEvent.select(box);
      const chord = screen.getByRole('button', { name: 'Chord' });
      if ((chord as HTMLButtonElement).disabled) continue;
      fireEvent.click(chord);
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    }
    // The keyboard says the same text again (Android does): no change.
    fireEvent.input(box, { target: { value: box.value } });
    act(() => box.blur());
    expect(save().getAttribute('aria-disabled')).toBe('true');
    await pressSave();
    expect(db.writes).toEqual([]);
    expect(JSON.stringify(db.row)).toBe(before);
  });

  it.each(STORED)('%s: only the artist changed, only the artist is written', async (_n, over) => {
    open(over);
    tab('Lyrics & chords');
    tab('Details');
    type('Artist', 'June Calloway');
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes).toEqual([{ artist: 'June Calloway' }]);
    expect(db.row).toEqual({ ...SONG, ...over, artist: 'June Calloway', updated_at: 't2' });
    expect(toast).toHaveBeenCalledWith('Saved for the band', 'success');
  });
});

describe('saving', () => {
  it('without a title: Save goes to it and says what is missing', async () => {
    open();
    type('Title', '');
    tab('Lyrics & chords');
    await pressSave();
    expect(screen.getByText('A song needs a title.')).toBeTruthy();
    expect(db.writes).toEqual([]);
  });

  it('no signal: waits on the phone, says so, and closes', async () => {
    open();
    type('Artist', 'June Calloway');
    setOnline(false);
    db.net = 'down';
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes).toEqual([]);
    expect(queued()).toHaveLength(1);
    expect(JSON.stringify(queued()[0].payload)).toContain('June Calloway');
    expect(toast.mock.calls[0][1]).toBe('info');
  });

  it('two people on different fields: both kept', async () => {
    open();
    type('Artist', 'June Calloway');
    db.before = () => (db.row = { ...db.row, key: 'C', updated_at: 'theirs', updated_by: 'marta' });
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row).toMatchObject({ artist: 'June Calloway', key: 'C' });
  });

  it('two people on the same field: the choice, with who, and mine is written only when chosen', async () => {
    open();
    type('Artist', 'June Calloway');
    db.before = () => (db.row = { ...db.row, artist: 'The Night Ferry', updated_at: 'theirs', updated_by: 'marta' });
    await pressSave();
    expect(await screen.findByText('Marta C. changed this song')).toBeTruthy();
    expect(screen.getByText('June Calloway')).toBeTruthy();
    expect(screen.getByText('The Night Ferry')).toBeTruthy();
    expect(db.row!.artist).toBe('The Night Ferry');
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use mine' }));
    });
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row!.artist).toBe('June Calloway');
  });
});

describe('closed with changes', () => {
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close the editor' }));

  it('kept on the device, said; the next opening brings it back; discard and its Undo', async () => {
    open();
    type('Artist', 'June Calloway');
    close();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toBe('Draft kept. Not saved for the band yet.');
    expect(db.writes).toEqual([]);
    cleanup();

    // "Open the editor again": done, so the note goes.
    const gone = vi.fn();
    window.addEventListener('bw:toast-dismiss', gone, { once: true });
    open();
    expect((gone.mock.calls[0][0] as CustomEvent).detail).toEqual({ id: 'kept-note' });
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('June Calloway');
    expect(screen.getByText('Your unsaved changes are back.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('Velvet Static');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('June Calloway');
    await pressSave();
    await waitFor(() => expect(db.writes).toEqual([{ artist: 'June Calloway' }]));
    cleanup();
    open();
    expect(screen.queryByText('Your unsaved changes are back.')).toBeNull();
  });

  it('the app closed by the phone: the draft is there too', () => {
    open();
    fireEvent.change(screen.getByRole('textbox', { name: 'Band note' }), { target: { value: 'Slow the bridge' } });
    window.dispatchEvent(new Event('pagehide'));
    cleanup();
    open();
    expect((screen.getByRole('textbox', { name: 'Band note' }) as HTMLTextAreaElement).value).toBe('Slow the bridge');
  });

  it('a file picked would be lost: it asks', async () => {
    open();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: 'Recording' }));
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File([new Uint8Array(64)], 'demo.mp3', { type: 'audio/mpeg' })] } });
    });
    expect(await screen.findByText('demo.mp3')).toBeTruthy();
    close();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByText('Save your changes?')).toBeTruthy();
  });

  it('a device that keeps nothing: it asks', () => {
    open();
    type('Artist', 'June Calloway');
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    close();
    full.mockRestore();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByText('Save your changes?')).toBeTruthy();
  });
});

describe('words brought in over the song’s', () => {
  const bring = async (text: string) => {
    fireEvent.click(screen.getByRole('button', { name: /^Import/ }));
    const file = new File([text], 'brooklyn.txt');
    // jsdom's File has no arrayBuffer().
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(text).buffer });
    fireEvent.change(document.querySelector('[data-import-file]')!, { target: { files: [file] } });
    const add = await screen.findByRole('button', { name: 'Add to the song' });
    await act(async () => void fireEvent.click(add));
  };

  it('a file with the same words and no chords: the band’s chords stay on them', async () => {
    open({ lyrics: '# Verse 1\n[Bb]Lights on the [F]bridge\n[Gm]Nobody sleeps on [Eb]Kent' });
    tab('Lyrics & chords');
    await bring('Lights on the bridge\nNobody sleeps on Kent\nNot tonight');
    await pressSave();
    expect(db.row!.lyrics).toContain('[Bb]Lights on the [F]bridge\n[Gm]Nobody sleeps on [Eb]Kent\nNot tonight');
  });

  it('a line that is gone: it says which chords went, and Undo brings all back', async () => {
    const lyrics = '# Verse 1\n[Bb]Lights on the [F]bridge\n[Gm]Nobody sleeps on [Eb]Kent';
    open({ lyrics });
    tab('Lyrics & chords');
    await bring('Lights on the bridge');
    expect(toast).toHaveBeenLastCalledWith('Gm, Eb went with their words. Undo brings them back.', 'info');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(save().getAttribute('aria-disabled')).toBe('true');
    expect(db.writes).toEqual([]);
  });
});

describe('the backing track beside the recording (335)', () => {
  const [TAKE, TRACK] = ['sb://song-files/band-1/audio/1-take.mp3', 'sb://song-files/band-1/track/2-track.wav'];
  const tempo = () => {
    fireEvent.click(screen.getByRole('button', { name: /^More tools/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Tempo & track/ }));
    return within(screen.getByRole('region', { name: 'Tempo & track' }));
  };
  it('one recording played over, as before: it says so, and offers a track; nothing to save', async () => {
    open({ audio_url: TAKE, other_audio_url: null, backing_track: true });
    const part = tempo();
    expect(part.getByText('The recording, until you add a track')).toBeTruthy();
    expect(part.getByRole('button', { name: 'Add a backing track' })).toBeTruthy();
    await pressSave();
    expect(db.writes).toEqual([]);
  });
  it('both: the track has its row; Band only keeps it, and the save turns them', async () => {
    open({ audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
    const part = tempo();
    expect(part.getByTestId('slot-track').textContent).toContain('track.wav');
    expect(screen.getByTestId('slot-recording').textContent).toContain('take.mp3');
    expect(part.getByRole('group', { name: 'Following the track' })).toBeTruthy();
    fireEvent.click(part.getByRole('tab', { name: 'Band only' }));
    expect(part.getByText('The backing track is kept for when you need it.')).toBeTruthy();
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes[0]).toMatchObject({ backing_track: false, audio_url: TAKE, other_audio_url: TRACK });
  });
  it('the track removed: the recording is played again', async () => {
    open({ audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
    fireEvent.click(tempo().getByRole('button', { name: 'Remove the backing track' }));
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes[0]).toMatchObject({ audio_url: TAKE, other_audio_url: null });
  });
});

describe('every entry of Expert is here', () => {
  it('Details on a phone, with More tools and Tempo & track open', () => {
    open({ audio_url: 'sb://song-files/band-1/demo.mp3', chord_chart: chart });
    fireEvent.click(screen.getByRole('button', { name: /^More tools/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Tempo & track/ }));
    for (const l of ['Title', 'Artist', 'BPM', 'Length', 'Band note']) expect(screen.getAllByLabelText(l).length, l).toBeGreaterThan(0);
    for (const b of ['Paste lyrics', 'Import chords', 'YouTube', 'Spotify', 'Score link', 'Ready', 'Learning', 'New genre', 'Transpose the band up', 'Transpose the band down', 'Time signature 4/4', 'One beat earlier', 'Replace the recording', 'Remove the chords link'])
      expect(screen.getAllByRole('button', { name: b }).length, b).toBeGreaterThan(0);
    expect(screen.getByRole('region', { name: 'Tempo & track' })).toBeTruthy();
  });

  it.each<[SongStep, string]>([['info', 'details'], ['words', 'words'], ['chords', 'words'], ['voices', 'words'], ['structure', 'chart'], ['files', 'details'], ['tempo', 'details'], ['timing', 'details']])('opened at %s: the %s part', (step, part) => {
    open({}, step);
    expect(screen.getByTestId('song-editor').getAttribute('data-editor')).toBe(part);
  });

  it('opened to set the tempo: the BPM is ready to type in', async () => {
    open({}, 'tempo');
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByLabelText('BPM')[0]));
  });

  it('the lines about lyrics and chords open them', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /^Edit the chords/ }));
    expect(screen.getByTestId('song-editor').getAttribute('data-editor')).toBe('words');
  });

  it('Undo in Lyrics & chords takes back the last change only there', () => {
    open({}, 'words');
    const box = () => screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
    const was = box().value;
    fireEvent.change(box(), { target: { value: `${was}\nAll night` } });
    expect(save().getAttribute('aria-disabled')).toBeNull();
    const undo = within(screen.getByTestId('song-editor')).getByRole('button', { name: 'Undo' });
    // Held back, the press leaves the focus in the words: the phone's keyboard stays.
    expect(fireEvent.mouseDown(undo)).toBe(false);
    expect(undo.closest('[data-keep-keyboard]')).not.toBeNull();
    fireEvent.click(undo);
    expect(box().value).toBe(was);
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });
});

describe('the Chart, corrected by hand (block 8)', () => {
  const written = {
    v: 1, source: 'ireal', title: 'Brooklyn Nights', key: 'G', time: '4/4', style: 'Soul',
    sections: [
      { label: 'Verse 1', bars: [{ chords: ['G'], repeatStart: true }, { chords: ['E-7', 'D/F#'], text: '  <4x>  ' }, { chords: ['%'] }, { chords: ['C'], repeatEnd: true, text: '3x' }] },
      { label: null, cue: 'soft', bars: [{ chords: ['%%'], span: 2 }, { chords: ['A-7'], time: '2/4', fermata: true, final: true }] },
    ],
  };
  const bars = () => screen.getAllByRole('button', { name: /^Bar \d+, / });
  const bar = (name: RegExp) => screen.getByRole('button', { name });
  const field = () => screen.getByRole('textbox', { name: 'Chords in this bar' }) as HTMLInputElement;
  const pad = () => document.querySelector('[data-bars-pad]') as HTMLElement | null;

  it('every bar and section opened, each tool looked at: nothing to save, nothing written', async () => {
    open({ chord_chart: written }, 'chords' as SongStep);
    tab('Chart');
    const was = JSON.stringify(db.row);
    for (let i = 0; i < bars().length; i++) {
      fireEvent.click(bars()[i]);
      fireEvent.focus(field());
      fireEvent.change(field(), { target: { value: `${field().value} ` } });
      fireEvent.blur(field());
      for (const m of ['Repeats', 'Bar', 'Chords']) fireEvent.click(within(pad()!).getByRole('button', { name: m }));
      fireEvent.click(within(pad()!).getByRole('button', { name: 'Done' }));
    }
    for (const s of screen.getAllByRole('button', { name: /^Whole section/ })) {
      fireEvent.click(s);
      const name = screen.getByRole('textbox', { name: 'Section name' }) as HTMLInputElement;
      fireEvent.change(name, { target: { value: `${name.value} ` } });
      fireEvent.blur(name);
      fireEvent.click(within(pad()!).getByRole('button', { name: 'Done' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Every bar' }));
    fireEvent.click(screen.getByRole('button', { name: 'With repeats' }));
    expect(save().getAttribute('aria-disabled')).toBe('true');
    await pressSave();
    expect(db.writes).toEqual([]);
    expect(JSON.stringify(db.row)).toBe(was);
  });

  it('a chord typed in one bar: Save writes that bar only, and Undo takes it back whole', async () => {
    open({ chord_chart: written });
    tab('Chart');
    fireEvent.click(bar(/^Bar 1, Verse 1/));
    for (const x of ['B', 'Bm', 'Bm7']) fireEvent.change(field(), { target: { value: x } });
    fireEvent.click(within(screen.getByTestId('song-editor')).getByRole('button', { name: 'Undo' }));
    expect(field().value).toBe('G');
    expect(save().getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(field(), { target: { value: 'Bm7' } });
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const want = JSON.parse(JSON.stringify(written));
    want.sections[0].bars[0].chords = ['B-7'];
    expect(JSON.stringify(db.writes)).toBe(JSON.stringify([{ chord_chart: want }]));
  });

  it('Enter goes to the next bar; what is no chord is said and never saved', () => {
    open({ chord_chart: written });
    tab('Chart');
    fireEvent.click(bar(/^Bar 1, Verse 1/));
    fireEvent.change(field(), { target: { value: 'Em' } });
    fireEvent.submit(field().form!);
    expect(field().value).toBe('Em7 D/F#');
    fireEvent.change(field(), { target: { value: 'hello there' } });
    fireEvent.submit(field().form!);
    expect(screen.getByText('Up to 4 chords, like C G/B.')).toBeTruthy();
    expect(bar(/^Bar 2, Verse 1/).getAttribute('aria-label')).toMatch(/Em7 D\/F[#♯]/);
    expect(bar(/^Bar 1, Verse 1/).getAttribute('aria-label')).toContain('Em');
  });

  it('a repeat put in, then the chart written out: its bars still open the bar they come from', () => {
    const plain = { v: 1, source: 'ireal', title: 'Brooklyn Nights', sections: [{ label: 'Verse', bars: [{ chords: ['G'] }, { chords: ['C'] }] }] };
    open({ chord_chart: plain });
    tab('Chart');
    expect(screen.queryByRole('button', { name: 'Every bar' })).toBeNull();
    fireEvent.click(bar(/^Bar 1, Verse/));
    fireEvent.click(within(pad()!).getByRole('button', { name: 'Repeats' }));
    fireEvent.click(within(pad()!).getByRole('button', { name: 'Repeat from here' }));
    expect(pad()!.textContent).toContain('Repeat to here');
    fireEvent.click(bar(/^Bar 2, Verse/));
    fireEvent.click(within(pad()!).getByRole('button', { name: 'Repeat to here' }));
    expect(pad()!.textContent).toContain('Plays 4 bars');
    fireEvent.click(screen.getByRole('button', { name: 'Every bar' }));
    expect(bars()).toHaveLength(4);
    fireEvent.click(bars()[2]);
    expect(pad()!.textContent).toContain('Bar 1 · Verse');
    fireEvent.click(bars()[3]);
    expect(pad()!.textContent).toContain('Bar 2 · Verse');
  });

  it('the next key goes on to the next bar, its chords selected: a letter writes over them', () => {
    open({ chord_chart: written });
    tab('Chart');
    fireEvent.click(bar(/^Bar 1, Verse 1/));
    const input = () => field() as HTMLInputElement;
    input().focus();
    fireEvent.change(input(), { target: { value: 'Bm7 E' } });
    fireEvent.submit(input().closest('form')!);
    expect(pad()!.textContent).toContain('Bar 2 · Verse');
    expect(input().value).not.toBe('Bm7 E');
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, input().value.length]);
  });

  it('every D.S. and D.C. is behind one button that says which one the bar has', () => {
    open({ chord_chart: written });
    tab('Chart');
    fireEvent.click(bar(/^Bar 1, Verse 1/));
    fireEvent.click(within(pad()!).getByRole('button', { name: 'Repeats' }));
    const backs = () => within(pad()!).getByRole('button', { name: /^Go back in the song/ });
    const shown = () => !within(pad()!).getByRole('button', { name: 'D.S. al Coda' }).className.split(' ').includes('hidden');
    expect(backs().textContent).toBe('D.S. / D.C.');
    expect(shown()).toBe(false);
    fireEvent.click(backs());
    expect(backs().getAttribute('aria-expanded')).toBe('true');
    expect(shown()).toBe(true);
    fireEvent.click(within(pad()!).getByRole('button', { name: 'D.S. al Coda' }));
    // Chosen: the button carries it, the others fold away. Opened again, a tap takes it off.
    expect(backs().textContent).toBe('D.S. al Coda');
    expect(shown()).toBe(false);
    expect(bar(/^Bar 1, Verse 1/).getAttribute('aria-label')).toContain('D.S. al Coda');
    fireEvent.click(backs());
    fireEvent.click(within(pad()!).getByRole('button', { name: 'D.S. al Coda' }));
    expect(backs().textContent).toBe('D.S. / D.C.');
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });

  it('the last section out: the song has no chart, and Undo brings it back', async () => {
    const one = { v: 1, source: 'ireal', title: 'Brooklyn Nights', sections: [{ label: 'Verse', bars: [{ chords: ['G'] }] }] };
    open({ chord_chart: one });
    tab('Chart');
    fireEvent.click(bar(/^Whole section: Verse/));
    fireEvent.click(within(pad()!).getByRole('button', { name: 'Delete the section' }));
    expect(screen.getByRole('button', { name: 'Write it by hand' })).toBeTruthy();
    expect(pad()).toBeNull();
    fireEvent.click(within(screen.getByTestId('song-editor')).getAllByRole('button', { name: 'Undo' })[0]);
    expect(bars()).toHaveLength(1);
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });

  it('the whole chart removed by a tap: said, and one tap brings it back, also from another tab or a kept draft', async () => {
    open({ chord_chart: written });
    tab('Chart');
    const back = () => within(screen.getByText(/^Chart removed: Brooklyn Nights, 6 bars/).closest('[role="status"]') as HTMLElement).getByRole('button', { name: 'Undo' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove the chart' }));
    tab('Details');
    tab('Chart');
    fireEvent.click(back());
    expect(save().getAttribute('aria-disabled')).toBe('true');
    // Corrected first, then removed: what comes back is the corrected one.
    fireEvent.click(bar(/^Bar 1, Verse 1/));
    fireEvent.change(field(), { target: { value: 'Bm7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove the chart' }));
    fireEvent.click(back());
    expect(bar(/^Bar 1, Verse 1/).getAttribute('aria-label')).toContain('Bm7');
    fireEvent.click(screen.getByRole('button', { name: 'Remove the chart' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close the editor' }));
    cleanup();
    open({ chord_chart: written });
    tab('Chart');
    fireEvent.click(back());
    expect(bars().length).toBeGreaterThan(3);
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });

  it('a chart added and taken back with Undo was never there: nothing says "removed"', () => {
    open({});
    tab('Chart');
    fireEvent.click(screen.getByRole('button', { name: 'Write it by hand' }));
    fireEvent.click(within(screen.getByTestId('song-editor')).getByRole('button', { name: 'Undo' }));
    expect(screen.queryByText(/^Chart removed/)).toBeNull();
  });

  it('the words, or the chart, in another key: that is said with Transpose, not a list of chords', () => {
    const G = { v: 1, source: 'ireal', title: 'Brooklyn Nights', key: 'G', sections: [{ label: 'A', bars: ['G', 'D', 'E-', 'C'].map((c) => ({ chords: [c] })) }] };
    const lyrics = '# Verse 1\n[A]Lights [E]on the [F#m]bridge [D]tonight';
    open({ key: 'G', lyrics, chord_chart: G });
    tab('Chart');
    expect(screen.queryByText(/not in the chart/)).toBeNull();
    screen.getByText('The chords on the words sound in A, the song is in G.');
    fireEvent.click(screen.getByRole('button', { name: 'Transpose −2' }));
    expect(screen.queryByText(/another key|sound in|not in the chart/)).toBeNull();
    cleanup();
    localStorage.clear();
    open({ key: 'A', lyrics, chord_chart: G });
    tab('Chart');
    screen.getByText('The chart is in G, the song is in A.');
    fireEvent.click(screen.getByRole('button', { name: 'Transpose +2' }));
    expect(bars()[0].getAttribute('aria-label')).toContain('A');
    expect(screen.queryByText(/The chart is in|not in the chart/)).toBeNull();
  });

  it('no chart: from the chords on the words, or by hand; Back closes the bar before the editor', () => {
    open({});
    tab('Chart');
    fireEvent.click(screen.getByRole('button', { name: 'From the chords on the words' }));
    expect(bars()).toHaveLength(2);
    expect(field().value).toBe('Bb');
    fireEvent.click(screen.getByRole('button', { name: 'Close the editor' }));
    expect(pad()).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });
});
