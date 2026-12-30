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
import { BROKEN_CHARTS } from '@/lib/__fixtures__/brokenCharts';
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
const open = (over: Row = {}, step: SongStep | null = null, liveV2 = false) => {
  db.row = { ...SONG, ...over };
  return render(<SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step={step} stepRev={0} onDone={onDone} onSaved={onSaved} onSetStatus={onSetStatus} liveV2={liveV2} />);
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

it('words nobody touched come back as the band keeps them: chords on their own line are no change of mine', async () => {
  const lyrics = 'Am        G\nHello from the river';
  open({ lyrics });
  type('Artist', 'Nora W');
  await pressSave();
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(db.writes[0]).toEqual({ artist: 'Nora W' });
  expect((onSaved.mock.calls[0][0] as Song).lyrics).toBe(lyrics);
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
  ...BROKEN_CHARTS.map(([name, chord_chart]): [string, Row] => [`a chart with holes: ${name}`, { chord_chart }]),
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

  it('kept on the device, said; the next opening brings it back; discard, and Bring back', async () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Bring back' }));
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
    expect((await screen.findAllByText('demo.mp3')).length).toBeGreaterThan(0);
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
    return within(screen.getByRole('region', { name: 'Track' }));
  };
  it('one recording played over, as before: it says so, and offers a track; nothing to save', async () => {
    open({ audio_url: TAKE, other_audio_url: null, backing_track: true });
    const part = tempo();
    expect(part.getByTestId('slot-track').textContent).toContain('The recording, as the backing track');
    expect(part.getByRole('button', { name: 'Add a backing track' })).toBeTruthy();
    await pressSave();
    expect(db.writes).toEqual([]);
  });
  it('both: the track has its row; Band only keeps it, and the save turns them', async () => {
    open({ audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
    const part = tempo();
    expect(part.getByTestId('slot-track').textContent).toContain('track.wav');
    expect(screen.getByTestId('slot-recording').textContent).toContain('take.mp3');
    fireEvent.click(part.getByRole('switch', { name: 'Play over it' }));
    expect(part.getByText('Off: kept for when you need it.')).toBeTruthy();
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes[0]).toMatchObject({ backing_track: false, audio_url: TAKE, other_audio_url: TRACK });
  });
  it('a track just picked: its Track page can be opened at once, before it is saved', async () => {
    open({ audio_url: TAKE, other_audio_url: null, backing_track: true });
    const part = tempo();
    fireEvent.click(part.getByRole('button', { name: 'Add a backing track' }));
    await act(async () => {
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File([new Uint8Array(64)], 'track.mp3', { type: 'audio/mpeg' })] } });
    });
    expect((await part.findByTestId('slot-track')).textContent).toContain('track.mp3');
    expect(part.getByRole('button', { name: /^Make the words follow/ })).toBeTruthy();
  });
  it('the track removed: the recording is played again', async () => {
    open({ audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
    fireEvent.click(tempo().getByRole('button', { name: 'Remove the backing track' }));
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes[0]).toMatchObject({ audio_url: TAKE, other_audio_url: null });
  });
});

describe('the count-in of a song played with a track', () => {
  const TRACKED = { audio_url: 'sb://song-files/band-1/track/2-track.wav', other_audio_url: null, backing_track: true };
  const tempo = () => {
    return within(screen.getByRole('region', { name: 'Track' }));
  };
  const count = (part: ReturnType<typeof tempo>) => within(part.getByRole('group', { name: 'Count-in' }));
  it('says what Live does, one bar; "Already in the track" is saved as no bars', async () => {
    open(TRACKED, null, true);
    const part = tempo();
    expect(count(part).getByRole('button', { name: '1 bar' })).toHaveAttribute('aria-pressed', 'true');
    expect(part.queryByText(/^No count-in/)).toBeNull();
    fireEvent.click(count(part).getByRole('button', { name: 'Already in the track' }));
    expect(count(part).getByText('The app adds no clicks of its own.')).toBeTruthy();
    await pressSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.writes[0]).toEqual({ count_in_bars: 0 });
  });
  it('the band alone is counted in again: one bar, and it isn’t offered there', () => {
    open({ ...TRACKED, count_in_bars: 0 }, null, true);
    const part = tempo();
    expect(count(part).getByRole('button', { name: 'Already in the track' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(part.getByRole('switch', { name: 'Play over it' }));
    expect(count(part).queryByRole('button', { name: 'Already in the track' })).toBeNull();
    expect(count(part).getByRole('button', { name: '1 bar' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('the key it was in, while it is moved', () => {
  const near = () => document.querySelector('[data-numbers]')!.textContent;
  const row = () => document.querySelector('[data-transpose-band]')!;
  const up = () => fireEvent.click(screen.getByRole('button', { name: 'Transpose the band up' }));
  const start = (over: Row = {}) => {
    open(over);
    fireEvent.click(screen.getByRole('button', { name: /^More tools/ }));
  };
  it('not moved: nothing more; moved: the new key, how far, and the one it was, there and under Key', () => {
    start();
    expect(near()).not.toMatch(/Was/);
    expect(row().textContent).not.toMatch(/Was/);
    up();
    up();
    expect(near()).toContain('Was B♭ · +2');
    expect(row().textContent).toContain('Was B♭');
    expect(row().querySelector('[data-moved="2"]')!.textContent).toContain('C');
    fireEvent.click(screen.getByRole('button', { name: 'Transpose the band down' }));
    fireEvent.click(screen.getByRole('button', { name: 'Transpose the band down' }));
    expect(near()).not.toMatch(/Was/);
  });
  it('the key only written over moves nothing: nothing is said; moved from there, it was the one written', () => {
    start();
    type('Key', 'G');
    expect(near()).not.toMatch(/Was/);
    up();
    expect(near()).toContain('Was G · +1');
  });
  it('no key, only chords: how far, and no key made up', () => {
    start({ key: null });
    up();
    expect(near()).not.toMatch(/Was/);
    expect(row().textContent).toContain('+1');
  });
});

describe('a recording added', () => {
  // jsdom has no Blob.arrayBuffer.
  beforeEach(() => {
    Object.defineProperty(Blob.prototype, 'arrayBuffer', {
      configurable: true,
      value(this: Blob) {
        return new Promise((yes) => {
          const read = new FileReader();
          read.onload = () => yes(read.result);
          read.readAsArrayBuffer(this);
        });
      },
    });
  });
  afterEach(() => void delete (Blob.prototype as { arrayBuffer?: unknown }).arrayBuffer);
  /** A WAV of this many seconds, 8 bits at 8 kHz. */
  const wav = (seconds: number) => {
    const b = new Uint8Array(44 + seconds * 8000), v = new DataView(b.buffer);
    'RIFF'.split('').forEach((c, i) => v.setUint8(i, c.charCodeAt(0)));
    'WAVEfmt '.split('').forEach((c, i) => v.setUint8(8 + i, c.charCodeAt(0)));
    'data'.split('').forEach((c, i) => v.setUint8(36 + i, c.charCodeAt(0)));
    v.setUint32(4, b.length - 8, true), v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true), v.setUint32(28, 8000, true), v.setUint16(32, 1, true), v.setUint16(34, 8, true), v.setUint32(40, seconds * 8000, true);
    return new File([b], 'take.wav', { type: 'audio/wav' });
  };
  const add = async (seconds: number) => {
    fireEvent.click(screen.getByRole('button', { name: /^(Recording|Replace the recording)$/ }));
    await act(async () => {
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [wav(seconds)] } });
    });
    await screen.findByTestId('slot-recording');
  };
  const length = () => (screen.getByLabelText('Length') as HTMLInputElement).value;
  it('a song with no length takes the recording’s, the next one’s too, and gives it back with it', async () => {
    open({ duration_seconds: null });
    await add(40);
    await waitFor(() => expect(length()).toBe('0:40'));
    await add(65);
    await waitFor(() => expect(length()).toBe('1:05'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the recording' }));
    await waitFor(() => expect(length()).toBe(''));
  });
  it('swapped for one whose length can’t be read: not the length of the one before', async () => {
    open({ duration_seconds: null });
    await add(40);
    await waitFor(() => expect(length()).toBe('0:40'));
    await act(async () => {
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(['?'], 'broken.wav', { type: 'audio/wav' })] } });
    });
    await waitFor(() => expect(length()).toBe(''));
  });
  it('a length written by hand stays', async () => {
    open();
    await add(40);
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(length()).toBe('3:34');
    // Also written over the recording's own, whatever the next one is.
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '3:00' } });
    await add(65);
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(length()).toBe('3:00');
  });
  it('a link’s field opened by mistake: the file is still there to add, and takes its place', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /^More tools/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Recording link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Score link' }));
    expect(screen.getByRole('textbox', { name: 'Score link' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Score(?! link)/ })).toBeTruthy();
    await add(5);
    expect(screen.queryByRole('textbox', { name: 'Recording link' })).toBeNull();
  });
});

it('the chart’s card says what it is, not the song’s title again', () => {
  open({ chord_chart: chart });
  tab('Chart');
  const card = screen.getByRole('button', { name: 'Replace the chart' }).parentElement!;
  expect(card.textContent).toContain('Chart2 bars');
  expect(card.textContent).not.toContain('Brooklyn Nights');
});

describe('every entry of Expert is here', () => {
  it('Details on a phone, with More tools open', () => {
    open({ audio_url: 'sb://song-files/band-1/demo.mp3', chord_chart: chart });
    fireEvent.click(screen.getByRole('button', { name: /^More tools/ }));
    for (const l of ['Title', 'Artist', 'BPM', 'Length', 'Band note']) expect(screen.getAllByLabelText(l).length, l).toBeGreaterThan(0);
    for (const b of ['Paste lyrics', 'Import chords', 'YouTube', 'Spotify', 'Score link', 'Ready', 'Learning', 'New genre', 'Transpose the band up', 'Transpose the band down', 'Tap the tempo', 'Replace the recording', 'Remove the chords link'])
      expect(screen.getAllByRole('button', { name: b }).length, b).toBeGreaterThan(0);
    expect(screen.getByRole('region', { name: 'Track' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Time signature' })).toBeTruthy();
  });

  it.each<[SongStep, string]>([['info', 'details'], ['words', 'words'], ['chords', 'words'], ['voices', 'words'], ['structure', 'chart'], ['files', 'details'], ['tempo', 'details'], ['timing', 'details']])('opened at %s: the %s part', (step, part) => {
    open({}, step);
    expect(screen.getByTestId('song-editor').getAttribute('data-editor')).toBe(part);
  });

  it('opened to set the tempo: the BPM is ready to type in', async () => {
    open({}, 'tempo');
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByLabelText('BPM')[0]));
  });

  it('Details says the song has its lyrics and chords, and leaves opening them to the tabs', () => {
    open();
    expect(screen.getByText('This song has its lyrics. Pasting replaces them.')).toBeInTheDocument();
    expect(screen.getByText('This song has its chords.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit the/ })).toBeNull();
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

/** jsdom lays nothing out: each letter 10 px wide, so every word and chord has its place to tap. */
const laidOut = () => {
  Range.prototype.getClientRects = function () {
    const left = this.startOffset * 10;
    const right = (this.endContainer === this.startContainer ? this.endOffset : (this.startContainer.textContent ?? '').length) * 10;
    return [{ left, right, top: 0, bottom: 20, width: right - left, height: 20 }] as unknown as DOMRectList;
  };
};
afterEach(() => {
  delete (Range.prototype as Partial<Range>).getClientRects;
});

describe('what the band writes on the song (block 9)', () => {
  const WORDS = '# Verse 1\n[G]Paper lamps on [D]Canal\nSlow, conductor, slow';
  const onBars = { v: 1, source: 'ireal', title: 'Brooklyn Nights', key: 'G', time: '4/4', sections: [{ label: 'Verse 1', bars: [{ chords: ['G'], repeatStart: true }, { chords: ['D'], repeatEnd: true }] }] };
  const words = () => screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
  const at = (word: string) => {
    const box = words();
    act(() => box.focus());
    const i = box.value.indexOf(word) + 1;
    act(() => box.setSelectionRange(i, i));
    fireEvent(document, new Event('selectionchange'));
  };
  const select = (word: string) => {
    const box = words();
    act(() => box.focus());
    const i = box.value.indexOf(word);
    act(() => box.setSelectionRange(i, i + word.length));
    fireEvent(document, new Event('selectionchange'));
  };
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
  const saved = async () => {
    await pressSave();
    await waitFor(() => expect(db.writes).toHaveLength(1));
    return db.writes[0];
  };

  it('a sign on a word: saved with its word, one tap more takes it off', async () => {
    open({ lyrics: WORDS, band_marks: null }, 'words');
    at('lamps');
    press('Chord');
    press('Signs');
    expect(screen.getByText('Sign on “lamps”')).toBeInTheDocument();
    press('Build');
    press('Hold');
    expect([pressed('Build'), pressed('Hold')]).toEqual(['true', 'true']);
    press('Soft');
    expect([pressed('Build'), pressed('Soft')]).toEqual(['false', 'true']);
    press('Soft');
    press('Done');
    expect(await saved()).toEqual({ band_marks: { signs: [{ a: 'paper lamps on canal|0|1', w: 'lamps', l: 1, hold: true }] } });
  });

  it('back from another tab, a sign still stands beside its chord, not over it', () => {
    laidOut();
    const wide = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.matches('[data-chord], [data-sign]') ? 40 : 400; });
    try {
      open({ lyrics: '[Verse]\n[G]Paper lamps on Canal', band_marks: { signs: [{ a: 'paper lamps on canal|0|0', w: 'Paper', l: 0, t: 'Soft' }] } }, 'words');
      const lefts = () => [...document.querySelectorAll<HTMLElement>('[data-spots] [data-chord], [data-spots] [data-sign]')].map((e) => e.style.left);
      const first = lefts();
      expect(first).toEqual(['-4px', '36px']);
      fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
      expect(lefts()).toEqual(first);
    } finally {
      wide.mockRestore();
    }
  });

  it('its tools take room at the foot: the word picked comes back into sight', () => {
    const told: { el: Element; cb: () => void }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(private cb: () => void) {}
      observe(el: Element) { told.push({ el, cb: this.cb }); }
      unobserve() {}
      disconnect() {}
    });
    const was = Element.prototype.scrollIntoView;
    laidOut();
    try {
      open({ lyrics: WORDS, band_marks: null }, 'words');
      at('lamps');
      press('Chord');
      press('Signs');
      const seen: (string | null)[] = [];
      Element.prototype.scrollIntoView = function () { seen.push(this.getAttribute('aria-pressed')); };
      act(() => told.filter((x) => x.el.matches('[data-editor-body]')).forEach((x) => x.cb()));
      expect(seen).toEqual(['true']);
    } finally {
      Element.prototype.scrollIntoView = was;
      vi.unstubAllGlobals();
    }
  });

  it('the band’s own words; a repeat is no sign', async () => {
    open({ lyrics: WORDS, band_marks: null }, 'words');
    at('conductor');
    press('Chord');
    press('Signs');
    const own = screen.getByRole('textbox', { name: 'Your own words' });
    fireEvent.change(own, { target: { value: 'D.S. al Coda' } });
    press('Add');
    expect(screen.getByText('Repeats change the order played. Write the part out in the lyrics.')).toBeInTheDocument();
    expect(save().getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(own, { target: { value: 'drums only' } });
    press('Add');
    expect((await saved()).band_marks.signs).toEqual([{ a: 'slow, conductor, slow|0|1', w: 'conductor,', l: 2, t: 'drums only' }]);
  });

  it('a whole section, from its name', async () => {
    open({ lyrics: WORDS, band_marks: null }, 'words');
    at('Verse');
    press('Chord');
    press('Signs');
    expect(screen.getByText('Signs on Verse 1')).toBeInTheDocument();
    press('Bass only');
    expect((await saved()).band_marks.signs).toEqual([expect.objectContaining({ a: 'verse 1|0|-1', t: 'Bass only' })]);
  });

  it('with a chart they are on its bars: the word opens its bar, for every time or for one', async () => {
    open({ lyrics: WORDS, chord_chart: onBars, band_marks: null }, 'words');
    at('Canal');
    press('Chord');
    press('Signs');
    expect(screen.getByTestId('song-editor').getAttribute('data-editor')).toBe('chart');
    const pad = () => within(document.querySelector('[data-bars-pad="signs"]') as HTMLElement);
    expect(pad().getByText(/^Bar 2/)).toBeInTheDocument();
    fireEvent.click(pad().getByRole('button', { name: 'Every time' }));
    fireEvent.click(pad().getByRole('button', { name: 'Stop' }));
    fireEvent.click(pad().getByRole('button', { name: '2nd' }));
    expect(pad().getByRole('button', { name: 'Stop' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pad().getByRole('button', { name: 'Build' }));
    const w = await saved();
    expect(w.chord_chart.sections[0].bars[1]).toEqual({ chords: ['D'], repeatEnd: true, cue: 'Stop', times: { 2: 'Build' } });
    expect(w.band_marks).toEqual({ bars: [{ s: 'verse 1', o: 0, b: 1, cue: 'Stop', times: { 2: 'Build' } }] });
    expect(w.lyrics).toBeUndefined();
  });

  it('with a chart its signs show on the words too, to be read: a tap goes to their bar', async () => {
    laidOut();
    const cued = { ...onBars, sections: [{ label: 'Verse 1', cue: 'Bass only', bars: [{ chords: ['G'] }, { chords: ['D'], cue: 'Soft' }] }] };
    open({ lyrics: WORDS, chord_chart: cued, band_marks: null }, 'words');
    expect([...document.querySelectorAll('[data-chart-sign]')].map((x) => [x.getAttribute('data-chart-sign'), x.textContent])).toEqual([['0:-1', 'Bass only'], ['1:3', 'Soft']]);
    expect(save().getAttribute('aria-disabled')).toBe('true');
    press('Sign: Soft. Change it on the chart');
    expect(screen.getByTestId('song-editor').getAttribute('data-editor')).toBe('chart');
    const pad = within(document.querySelector('[data-bars-pad="signs"]') as HTMLElement);
    expect(pad.getByText(/^Bar 2/)).toBeInTheDocument();
    expect(pad.getByRole('button', { name: 'Soft' }).getAttribute('aria-pressed')).toBe('true');
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });

  it('words typed with a chart: its signs are never written on them', async () => {
    laidOut();
    const cued = { ...onBars, sections: [{ label: 'Verse 1', bars: [{ chords: ['G'] }, { chords: ['D'], cue: 'Soft' }] }] };
    open({ lyrics: WORDS, chord_chart: cued, band_marks: null }, 'words');
    fireEvent.change(words(), { target: { value: words().value.replace('Slow, conductor', 'Slower, conductor') } });
    const w = await saved();
    expect(w.lyrics).toBe(WORDS.replace('Slow, conductor', 'Slower, conductor'));
    expect(w.chord_chart).toBeUndefined();
    expect(w.band_marks?.signs).toBeUndefined();
  });

  it('the chart taken away and put back: its signs go on the words, and home again', async () => {
    const cued = { ...onBars, sections: [{ label: 'Verse 1', bars: [{ chords: ['G'] }, { chords: ['D'], cue: 'Soft' }] }] };
    open({ lyrics: WORDS, chord_chart: cued, band_marks: null });
    tab('Chart');
    press('Remove the chart');
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]);
    expect(save().getAttribute('aria-disabled')).toBe('true');
    press('Remove the chart');
    const w = await saved();
    expect(w.chord_chart).toBeNull();
    expect(w.band_marks.signs).toEqual([{ a: 'paper lamps on canal|0|3', w: 'Canal', l: 1, t: 'Soft' }]);
  });

  it('one whose word went away elsewhere: never on another word, put back by hand', async () => {
    laidOut();
    open({ lyrics: WORDS, band_marks: { signs: [{ a: 'we rode the last train|0|2', w: 'last', l: 40, t: 'Build' }] } }, 'words');
    expect(screen.getByText('1 mark lost its word: the lyrics changed.')).toBeInTheDocument();
    expect(save().getAttribute('aria-disabled')).toBe('true');
    press('Put back');
    expect(screen.getByText('“Build” was on “last”. Tap the word it goes on now.')).toBeInTheDocument();
    fireEvent.click(document.querySelector('[data-place="1:1"]')!);
    press('Put it on “lamps”');
    expect(screen.queryByText('1 mark lost its word: the lyrics changed.')).toBeNull();
    expect((await saved()).band_marks).toEqual({ signs: [{ a: 'paper lamps on canal|0|1', w: 'lamps', l: 1, t: 'Build' }] });
  });

  it('a style takes the band’s own name for this song; empty, it is the app’s again', async () => {
    open({ lyrics: WORDS, band_marks: { names: { sp: 'Whispered' } } }, 'words');
    select('lamps');
    press('Name the styles');
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of Backing' }), { target: { value: 'Theo ' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of Spoken' }), { target: { value: '' } });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Styles' })).getByRole('button', { name: 'Done' }));
    expect(within(screen.getByRole('group', { name: 'Styles' })).getByRole('button', { name: 'Theo' })).toBeInTheDocument();
    expect((await saved()).band_marks).toEqual({ names: { bv: 'Theo' } });
  });

  it('the names looked at and closed: nothing to save', () => {
    open({ lyrics: WORDS, band_marks: { names: { sp: 'Whispered' } } }, 'words');
    select('lamps');
    press('Name the styles');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Styles' })).getByRole('button', { name: 'Done' }));
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });
});

describe('the song’s colors and its chord shapes, on a big screen (block 15)', () => {
  const WORDS = '# Verse 1\n[G]Paper lamps on [D]Canal\n[G]Slow, conductor, slow';
  const words = () => screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
  const select = (what: string) => {
    const box = words();
    act(() => box.focus());
    const i = box.value.indexOf(what);
    act(() => box.setSelectionRange(i, i + what.length));
    fireEvent(document, new Event('selectionchange'));
  };
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const dots = (name: string) => within(screen.getByRole('group', { name }));
  const saved = async () => {
    await pressSave();
    await waitFor(() => expect(db.writes).toHaveLength(1));
    return db.writes[0];
  };
  beforeEach(() => document.documentElement.setAttribute('data-bw-wide', ''));
  afterEach(() => document.documentElement.removeAttribute('data-bw-wide'));

  it('words selected take a color, drawn at once; the words stay as they are', async () => {
    open({ lyrics: WORDS, band_marks: null }, 'words');
    expect(dots('Color of the words').getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-disabled', 'true');
    select('lamps on');
    fireEvent.click(dots('Color of the words').getByRole('button', { name: 'Blue' }));
    expect(dots('Color of the words').getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true');
    expect([...document.querySelectorAll('.bw-words-drawn .bw-ink')].map((e) => e.textContent)).toEqual(['lamps', 'on']);
    select('on');
    fireEvent.click(dots('Color of the words').getByRole('button', { name: 'No color' }));
    const w = await saved();
    expect(w.band_marks).toEqual({ tints: [{ a: 'paper lamps on canal|0|1', w: 'lamps', l: 1, c: 'blue' }] });
    expect(w.lyrics).toBeUndefined();
  });

  it('a color goes with its word when another is typed before it', async () => {
    open({ lyrics: WORDS, band_marks: { tints: [{ a: 'paper lamps on canal|0|1', w: 'lamps', l: 1, c: 'blue' }] } }, 'words');
    const box = words();
    act(() => box.focus());
    const next = box.value.replace('Paper ', 'Paper old ');
    fireEvent.change(box, { target: { value: next, selectionStart: next.indexOf('old') + 4 } });
    const w = await saved();
    expect(w.lyrics).toContain('old lamps');
    expect(w.band_marks.tints).toEqual([{ a: 'paper old lamps on canal|0|2', w: 'lamps', l: 1, c: 'blue' }]);
  });

  it('one chord, or all of them: the one colored alone takes it too', async () => {
    laidOut();
    open({ lyrics: WORDS, band_marks: null }, 'words');
    fireEvent.click(document.querySelector('[data-chord="1:3:0"]')!);
    fireEvent.click(dots('Color of this chord').getByRole('button', { name: 'Wine' }));
    expect(dots('Color of this chord').getByRole('button', { name: 'Wine' })).toHaveAttribute('aria-pressed', 'true');
    press('All the chords');
    fireEvent.click(dots('Color of all the chords').getByRole('button', { name: 'Olive' }));
    expect((await saved()).band_marks).toEqual({ inks: { chords: 'olive' } });
  });

  it('a style’s color, chosen with its name', async () => {
    open({ lyrics: WORDS, band_marks: null }, 'words');
    press('Name the styles');
    fireEvent.click(dots('Color of Backing').getByRole('button', { name: 'Teal' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Styles' })).getByRole('button', { name: 'Done' }));
    expect((await saved()).band_marks).toEqual({ inks: { bv: 'teal' } });
  });

  it('shapes: the next one, shown in the song; back to the words, and Undo', async () => {
    open({ lyrics: WORDS, band_marks: null }, 'words');
    press('Shapes');
    expect([...document.querySelectorAll('[data-chord-card]')].map((e) => e.getAttribute('data-chord-card'))).toEqual(['G', 'D']);
    press('Next shape, G');
    fireEvent.click(screen.getByRole('switch', { name: 'Show the shapes in the song' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Show the shapes in the song' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Show the shapes in the song' }));
    press('Back to the words');
    expect(words()).toBeInTheDocument();
    const { band_marks } = await saved();
    expect(band_marks.showShapes).toBe(true);
    expect(Object.keys(band_marks.shapes)).toEqual(['G']);
  });

  it('a shape drawn by hand, and the app’s again: nothing left to save', () => {
    open({ lyrics: WORDS, band_marks: null }, 'words');
    press('Shapes');
    press('Draw G by hand');
    const sheet = () => within(screen.getByRole('dialog', { name: 'G' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Fret 5, string 1' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Use this' }));
    expect(screen.getByText('Yours')).toBeInTheDocument();
    expect(save().getAttribute('aria-disabled')).toBeNull();
    press('Draw G by hand');
    fireEvent.click(sheet().getByRole('button', { name: 'The app’s shape' }));
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });

  it('on a phone too (phoneAsTablet.test.tsx): out of the way until something is picked, and what is there stays', async () => {
    document.documentElement.removeAttribute('data-bw-wide');
    const marks = { inks: { chords: 'olive' }, shapes: { G: '355433' }, showShapes: true };
    open({ lyrics: WORDS, band_marks: marks }, 'words');
    expect(screen.getByRole('button', { name: 'Shapes' })).toBeInTheDocument();
    expect(document.querySelector('[data-swatches]')).toBeNull();
    tab('Details');
    type('Title', 'Canal');
    const w = await saved();
    expect(w.band_marks).toBeUndefined();
  });
});

describe('"Edit song" opens on the part used last on this device', () => {
  const shown = () => screen.getByTestId('song-editor').dataset.editor;

  it('the first time ever: Details; then where it was left', () => {
    const first = open();
    expect(shown()).toBe('details');
    tab('Chart');
    first.unmount();
    open();
    expect(shown()).toBe('chart');
  });

  it('asked from a precise place: there, and that is the part used last', () => {
    localStorage.setItem('bw-editor-tab', 'chart');
    const asked = open({}, 'lyrics');
    expect(shown()).toBe('words');
    asked.unmount();
    open();
    expect(shown()).toBe('words');
  });

  /** A draft kept on the device, made by writing and closing the app. */
  const keep = (write: () => void, step: SongStep) => {
    open({}, step);
    write();
    window.dispatchEvent(new Event('pagehide'));
    cleanup();
  };
  const band = () => fireEvent.change(screen.getByRole('textbox', { name: 'Band note' }), { target: { value: 'Slow the bridge' } });

  it('a kept draft is back: where it is, not on a part used since that has none of it', () => {
    keep(band, 'notes');
    localStorage.setItem('bw-editor-tab', 'chart');
    open();
    expect(shown()).toBe('details');
    expect(screen.getByText('Your unsaved changes are back.')).toBeTruthy();
    // Landed there for the draft, not gone there: the part used last is as it was.
    expect(localStorage.getItem('bw-editor-tab')).toBe('chart');
  });

  it('something unreadable kept on the device: Details', () => {
    localStorage.setItem('bw-editor-tab', 'voices');
    open();
    expect(shown()).toBe('details');
  });
});
