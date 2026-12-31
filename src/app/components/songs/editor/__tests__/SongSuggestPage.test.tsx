// "Suggest a change" on the new song page (12-26): the editor itself, and what is written goes to the
// admins. The real screen, the real service and offline queue, over a table that takes what the server
// takes (108: lyrics and chart, or a note, and a message). Made-up song (New York).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ sent: [] as Row[], wrote: [] as string[], fail: null as null | ((row: Row) => unknown) }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let row: Row | null = null;
    const run = async () => {
      if (!row) return { data: [], error: null };
      const error = db.fail?.(row) ?? null;
      if (!error) db.sent.push(row);
      return { data: error ? null : row, error };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'insert' && table === 'song_suggestions') return (r: Row) => ((row = r), chain);
        if (k === 'insert' || k === 'update' || k === 'upsert' || k === 'delete') return () => (db.wrote.push(`${table}.${k}`), chain);
        return () => chain;
      },
    });
    return chain;
  };
  return {
    isDemoMode: false,
    supabase: { from, rpc: async (name: string) => (db.wrote.push(name), { data: null, error: null }), auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});
const band = vi.hoisted(() => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', user_role: 'member', members: [] }, isAdmin: false }));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/sessionUser', async (orig) => ({ ...(await orig<object>()), sessionUserId: async () => 'me' }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => []) }));
const toast = vi.hoisted(() => vi.fn((..._: unknown[]) => 'left'));
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: toast }));

import { SongSuggestPage } from '../SongSuggestPage';
import { resetMoreTools } from '../EditorScreen';
import type { Song } from '@/lib/services/songs';
import type { SongStep } from '@/lib/songEdit';
import { parseDetailsMessage } from '@/lib/songDetailsSuggestion';

const chart = { v: 1, source: 'ireal', title: 'Brooklyn Nights', key: 'G', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['G'] }, { chords: ['Em7', 'D'] }] }] };
const SONG: Row = {
  id: 'song-1', band_id: 'band-1', title: 'Brooklyn Nights', artist: 'Velvet Static', key: 'Bb', bpm: 96, time_signature: '4/4', duration_seconds: 214, status: 'ready',
  lyrics: '# Verse 1\n[Bb]Lights on the [F]bridge\n{bv}Every window glows{/bv}', notes: 'Watch the ending', chord_chart: null, band_marks: null, updated_at: 't1',
};
const onDone = vi.fn();
const at = (over: Row, step: SongStep | null) => <SongSuggestPage song={{ ...SONG, ...over } as unknown as Song} pane={false} step={step} onDone={onDone} />;
const open = (over: Row = {}, step: SongStep | null = null) => render(at(over, step));
const root = () => screen.getByTestId('song-editor');
const send = () => screen.getByRole('button', { name: 'Send to the admins' });
const press = async (el: HTMLElement) => act(async () => void fireEvent.click(el));
const words = () => root().querySelector<HTMLTextAreaElement>('[data-editor-step="words"] textarea')!;
const write = (from: string, to: string) => {
  const box = words();
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: box.value.replace(from, to) } });
  fireEvent.blur(box);
};
const note = () => screen.getByLabelText('Note for the whole band');
const KEY = 'bw:form-draft:v1:song-suggest:me:song-1';

beforeEach(() => {
  localStorage.clear();
  resetMoreTools();
  Object.assign(db, { sent: [], wrote: [], fail: null });
  onDone.mockClear();
  toast.mockClear();
});
afterEach(cleanup);

describe('Suggest a change is the editor, and it goes to the admins', () => {
  it('words changed on the page: one suggestion, as the server keeps it, and nothing written on the song', async () => {
    open({}, 'lyrics');
    expect(root().querySelector('[data-editor-head]')!.textContent).toContain('Your suggestion');
    expect(send().getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    // Never the brackets: the words, their chords over them.
    expect(words().value).not.toContain('[Bb]');
    write('bridge', 'river');
    await press(send());
    expect(db.sent).toHaveLength(1);
    expect(db.sent[0]).toMatchObject({ band_id: 'band-1', song_id: 'song-1', kind: 'lyrics', message: null });
    expect(db.sent[0].proposed).toEqual({ lyrics: '# Verse 1\n[Bb]Lights on the [F]river\n{bv}Every window glows{/bv}' });
    expect(db.wrote.filter((x) => x !== 'bw_band_features')).toEqual([]);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenLastCalledWith('Sent. The band’s song changes when the admins accept it.', 'success');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('the chart alone goes as chords, without the words; it can be changed, not taken away', async () => {
    open({ chord_chart: chart }, 'structure');
    expect(screen.queryByRole('button', { name: 'Remove the chart' })).toBeNull();
    await press(screen.getByRole('button', { name: 'Chorus' }));
    await press(send());
    expect(db.sent).toHaveLength(1);
    expect(db.sent[0].kind).toBe('chords');
    expect(Object.keys(db.sent[0].proposed)).toEqual(['chord_chart']);
    expect(db.sent[0].proposed.chord_chart.sections).toHaveLength(2);
  });

  it('key, tempo, a note and a message: each as it is read today, the message with the first', async () => {
    open();
    fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '92' } });
    expect(root().querySelector('[data-details-change]')!.textContent).toContain('92');
    fireEvent.change(note(), { target: { value: 'We end on the chorus twice' } });
    fireEvent.change(screen.getByLabelText('Message for the admins (optional)'), { target: { value: 'It breathes more' } });
    await press(send());
    expect(db.sent.map((r) => [r.kind, r.proposed.note])).toEqual([['note', 'BPM: 96 to 92'], ['note', 'We end on the chorus twice']]);
    expect(parseDetailsMessage(db.sent[0].message)).toEqual({ proposed: { bpm: 92 }, message: 'It breathes more' });
    expect(db.sent[1].message).toBeNull();
  });

  it('what a suggestion can’t carry has no tool: colors, styles, shapes, files, the title', () => {
    open({}, 'lyrics');
    // The bar over the keys, with words selected.
    fireEvent.focus(words());
    words().setSelectionRange(8, 14);
    fireEvent.select(words());
    expect(root().querySelector('[data-words-bar]')).toBeTruthy();
    for (const name of ['Mark', 'Shapes', 'Signs', 'Name the styles']) expect(within(root()).queryByRole('button', { name })).toBeNull();
    expect(root().querySelector('[data-color-button], [data-word-inks]')).toBeNull();
    fireEvent.blur(words());
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(root().querySelector('[data-files-input]')).toBeTruthy(); // the hidden input is the editor's; nothing opens it
    expect(screen.queryByText('Recording')).toBeNull();
  });

  // The browser run, Duo half folded: the note for the band lay across the fold (y 426 to 498, the fold from 455 to 495).
  it('Details in two parts, one for each half of the Duo half folded: the song’s numbers, then what is written', () => {
    open({}, 'details' as SongStep);
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    const [left, right] = ['left', 'right'].map((side) => root().querySelector<HTMLElement>(`[data-editor-columns] > [data-editor-${side}]`)!);
    expect(left.querySelector('[data-numbers]')).toBeTruthy();
    expect(left.querySelector('textarea')).toBeNull();
    expect(right.contains(note())).toBe(true);
    expect(right.querySelector('[data-editor-step="message"] input')).toBeTruthy();
  });

  it('who sings is there to read only, and the message to ask for it is one tap away', async () => {
    open({}, 'lyrics');
    expect(root().querySelector('[data-voice-legend]')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Who sings what|Name the styles/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Styles' })).toBeNull();
    expect(screen.getByText('To change who sings a line, write it in the message for the admins.')).toBeTruthy();
    await press(screen.getByRole('button', { name: 'Message' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Message for the admins (optional)')));
  });

  it('a chart written for a song that has none leaves the band’s signs on its words', async () => {
    const marks = { v: 1, signs: [{ l: 1, w: 0, t: 'Stop', h: 'Lights on the bridge' }] };
    open({ band_marks: marks }, 'structure');
    await press(screen.getByRole('button', { name: 'From the chords on the words' }));
    await press(send());
    expect(JSON.stringify(db.sent[0].proposed)).not.toContain('Stop');
  });
});

describe('nothing written is lost', () => {
  it.each([
    ['the words only, another part used since: the words', false, 'chart', 'words'],
    ['the words and a note, the note’s part used last: there', true, 'details', 'details'],
    ['the words and a note, a part with neither used last: the words', true, 'chart', 'words'],
  ])('a draft is back where it is (%s)', (_, noted, last, lands) => {
    open({}, 'lyrics');
    write('bridge', 'river');
    if (noted) {
      fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
      fireEvent.change(note(), { target: { value: 'Twice' } });
    }
    window.dispatchEvent(new Event('pagehide'));
    cleanup();
    localStorage.setItem('bw-editor-tab', last);
    open();
    expect(root().dataset.editor).toBe(lands);
    expect(screen.getByText('Your draft is back. Not sent yet.')).toBeTruthy();
  });

  it('closed before it is sent: kept, said, and back when it is opened again', async () => {
    const { unmount } = open({}, 'lyrics');
    write('bridge', 'river');
    await press(screen.getByRole('button', { name: 'Close the editor' }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenLastCalledWith('Draft kept. Not sent yet.', 'info');
    unmount();
    open({}, 'lyrics');
    expect(words().value).toContain('river');
    expect(screen.getByText('Your draft is back. Not sent yet.')).toBeTruthy();
    await press(screen.getByRole('button', { name: 'Discard' }));
    expect(words().value).toContain('bridge');
    // The note and the message come back with the rest.
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('the band changed another part since: that one is the band’s, mine stays, and nothing is said', () => {
    const { unmount } = open({}, 'lyrics');
    write('bridge', 'river');
    unmount();
    open({ bpm: 100, updated_at: 't2' });
    // It opens on the part used last (the words): the tempo is in Details.
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect((screen.getByLabelText('BPM') as HTMLInputElement).value).toBe('100');
    expect(root().querySelector('[data-details-change]')).toBeNull();
    expect(screen.getByText('Your draft is back. Not sent yet.')).toBeTruthy();
  });

  it('the band changed the same words, before or while it is written: said before it is sent', () => {
    const view = open({}, 'lyrics');
    write('bridge', 'river');
    view.rerender(at({ lyrics: '# Verse 1\n[Bb]Lights on the [F]tunnel', updated_at: 't2' }, 'lyrics'));
    expect(words().value).toContain('river');
    expect(screen.getByText(/^The band changed the song while you were writing/)).toBeTruthy();
    view.unmount();
    open({ lyrics: '# Verse 1\n[Bb]Lights on the [F]subway', updated_at: 't3' }, 'lyrics');
    expect(screen.getByText(/^Your draft is back. The band changed the song since/)).toBeTruthy();
  });

  it('what the sheet before it had kept is taken over, note and message too', async () => {
    localStorage.setItem('bw:suggest-draft:me:song-1', JSON.stringify({
      v: 2, message: 'As we sing it', note: 'Watch the stop',
      text: { value: '# Verse 1\n[Bb]Lights on the [F]river', base: SONG.lyrics },
      details: { key: 'C', bpm: '96', duration: 214, base: JSON.stringify(['Bb', 96, 214]), message: '' },
    }));
    open({}, 'lyrics');
    expect(words().value).toContain('river');
    expect(localStorage.getItem('bw:suggest-draft:me:song-1')).toBeNull();
    await press(send());
    expect(db.sent.map((r) => r.kind)).toEqual(['lyrics', 'note', 'note']);
    expect(db.sent[0].message).toBe('As we sing it');
    expect(parseDetailsMessage(db.sent[1].message)?.proposed).toEqual({ key: 'C' });
    expect(db.sent[2].proposed).toEqual({ note: 'Watch the stop' });
  });

  it('the second part refused: the first isn’t sent again', async () => {
    open({}, 'lyrics');
    write('bridge', 'river');
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    fireEvent.change(note(), { target: { value: 'We end on the chorus twice' } });
    db.fail = (row) => (row.kind === 'note' ? { message: 'boom', code: 'XX000' } : null);
    await press(send());
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('One part was sent, this is what’s left.');
    db.fail = null;
    await press(screen.getByRole('button', { name: 'Try again' }));
    expect(db.sent.map((r) => r.kind)).toEqual(['lyrics', 'note']);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('no signal: kept on the phone to go by itself, and it says so', async () => {
    open({}, 'lyrics');
    write('bridge', 'river');
    db.fail = () => ({ message: 'TypeError: Failed to fetch', code: '' });
    await press(send());
    expect(toast).toHaveBeenLastCalledWith('Saved on this device. It goes to the admins when you’re back online.', 'info');
    expect(onDone).toHaveBeenCalledTimes(1);
    const kept = Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)!)).join();
    expect(kept).toContain('river');
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
