import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/*
 * Owner, 12-22: lyrics as easy as chords. Find lyrics opens a web search with
 * the song in it; the person copies the words, comes back, and one tap on
 * Paste lyrics brings them in, cleaned and split, with a preview to accept or
 * edit. The work in the form survives the trip. Made-up words only.
 */
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
const band = { selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true };
vi.mock('@/lib/BandContext', () => ({ useBand: () => band, useOptionalBand: () => band }));
const who = vi.hoisted(() => ({ id: 'me' }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: who.id }, profile: null }), useOptionalAuth: () => ({ user: { id: who.id } }) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => []) }));
const edit = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/songDraftSave', () => ({ saveSongDraft: edit.save }));
const link = vi.hoisted(() => ({ open: vi.fn(async (_url: string) => {}) }));
vi.mock('@/lib/openLink', async (orig) => ({ ...(await orig<object>()), openLinkInApp: link.open }));
const queue = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/lib/offline/repertoireQueue', async (orig) => ({
  ...(await orig<object>()),
  createSongOrQueue: queue.create,
  findWaitingDuplicate: async () => null,
  findDuplicateNearby: async () => null,
}));
const clip = vi.hoisted(() => ({ read: vi.fn(async () => '') }));
vi.mock('@/lib/clipboardText', () => ({ readClipboardText: clip.read }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SongEditor } from '../SongEditor';
import { AddSongSheet } from '../QuickAddSong';
import { ChordImportSheet } from '@/app/components/rehearsal/ChordImportSheet';
import type { Song } from '@/lib/services/songs';
import { changedFields, draftOf } from '@/lib/songDraft';
import { keptEditOf, readKeptEdit, songEditorDraftKey } from '@/lib/songEditorDraft';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

// Signed in, as the app says it to the offline queue (a song's save looks there first).
beforeEach(() => setOfflineQueueUser('me'));

const PAGE = 'Paper Boats Lyrics\nPaper boats on a rainy street\nSailing slow on tired feet\n\nFloat away, float away\nBoats of yesterday\n\nLanterns on a sleeping town\nRain is slowly coming down\n\nFloat away, float away\nBoats of yesterday12Embed';
const NAMED = '# Verse 1\nPaper boats on a rainy street\nSailing slow on tired feet\n\n# Chorus\nFloat away, float away\nBoats of yesterday\n\n# Verse 2\nLanterns on a sleeping town\nRain is slowly coming down\n\n# Chorus\nFloat away, float away\nBoats of yesterday';

const song = { id: 'song-1', band_id: 'band-1', title: 'Paper Boats', artist: 'The Test Band', key: '', status: 'ready', lyrics: '', updated_at: 't1' } as unknown as Song;
const editor = (over: Partial<Song> = {}, on: { onDone?: () => void } = {}) =>
  render(<SongEditor song={{ ...song, ...over } as Song} pane={false} step="lyrics" onDone={on.onDone ?? (() => {})} onSaved={() => {}} onSetStatus={() => {}} liveV2={false} />);
const words = () => (screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement).value;
/** The sheet has gone (it slides out). */
const gone = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Paste lyrics' })).toBeNull());
const paste = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Paste lyrics' }));
  const sheet = await screen.findByRole('dialog', { name: 'Paste lyrics' });
  // It opens on its file page, and an effect moves it to what was pasted: on a slow machine the test got there first.
  await waitFor(() => expect(within(sheet).queryByRole('button', { name: 'Choose a file' })).toBeNull());
  return sheet;
};

beforeEach(() => {
  clip.read.mockReset().mockResolvedValue(PAGE);
  link.open.mockClear();
  edit.save.mockReset();
  queue.create.mockReset().mockImplementation(async (row: object) => ({ song: { ...row, id: 'new-1' } }));
  who.id = 'me';
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Find lyrics, Paste lyrics', () => {
  it('the search has title and artist in it; the clipboard is read only on the tap', async () => {
    editor();
    fireEvent.click(screen.getByRole('button', { name: 'Find lyrics' }));
    expect(new URL(link.open.mock.calls[0][0]).searchParams.get('q')).toBe('Paper Boats The Test Band lyrics');
    expect(clip.read).not.toHaveBeenCalled();
    await paste();
    expect(clip.read).toHaveBeenCalledTimes(1);
  });

  it('one tap shows them cleaned and split, says what was left out; Use brings them in, Undo takes them back', async () => {
    editor();
    const sheet = await paste();
    expect(within(sheet).getByText('Paper boats on a rainy street')).toBeTruthy();
    expect(sheet.querySelector('[data-left-out]')?.textContent).toContain('Paper Boats Lyrics · 12Embed');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use these lyrics' }));
    await gone();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the words' }));
    expect(words()).toBe(NAMED);
    fireEvent.click(within(document.querySelector('[data-lyrics-undo]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect(words()).toBe('');
  });

  it('the words can be corrected in the preview', async () => {
    editor();
    const sheet = await paste();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit the words' }));
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Lyrics' }), { target: { value: '# Verse\nOnly this line' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use these lyrics' }));
    await gone();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the words' }));
    expect(words()).toBe('# Verse\nOnly this line');
  });

  it('lyrics already there are replaced only after saying so, and Undo brings them back', async () => {
    editor({ lyrics: 'Our own words' } as Partial<Song>);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the words' }));
    const sheet = await paste();
    expect(within(sheet).getByText('These lyrics replace the ones the song has now.')).toBeTruthy();
    expect(words()).toBe('Our own words');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use these lyrics' }));
    expect(words()).toBe(NAMED);
    fireEvent.click(within(document.querySelector('[data-lyrics-undo]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect(words()).toBe('Our own words');
  });

  it('an empty or blocked clipboard: says it, with a field to paste into', async () => {
    clip.read.mockResolvedValueOnce('  ');
    editor();
    const sheet = await paste();
    expect(within(sheet).getByRole('alert').textContent).toBe('The clipboard is empty: copy the lyrics first.');
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Paste lyrics' })).toBeNull());
    clip.read.mockRejectedValueOnce(new Error('NotAllowedError'));
    const again = await paste();
    await waitFor(() => expect(within(again).getByRole('alert').textContent).toBe('Could not read the clipboard: paste into the box below.'));
    fireEvent.change(within(again).getByRole('textbox', { name: 'Lyrics' }), { target: { value: PAGE } });
    fireEvent.click(within(again).getByRole('button', { name: 'Preview' }));
    expect(within(again).getByText('Lanterns on a sleeping town')).toBeTruthy();
  });

  it('no signal: the search says why, pasting goes on', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    editor();
    fireEvent.click(screen.getByRole('button', { name: 'Find lyrics' }));
    expect(link.open).not.toHaveBeenCalled();
    expect(screen.getByText('No signal: the search needs it. You can still paste lyrics you copied.')).toBeTruthy();
    await paste();
  });

  it('a song without a title yet: the import sheet asks it for the search, and the song takes it', () => {
    const onPick = vi.fn();
    render(<ChordImportSheet open onClose={() => {}} onPick={onPick} title="" initialTab="lyrics" />);
    expect((screen.getByRole('button', { name: 'Find lyrics' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Song title'), { target: { value: 'Paper Boats' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find lyrics' }));
    expect(new URL(link.open.mock.calls[0][0]).searchParams.get('q')).toBe('Paper Boats lyrics');
    fireEvent.change(screen.getByRole('textbox', { name: 'Lyrics' }), { target: { value: PAGE } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use these lyrics' }));
    expect(onPick).toHaveBeenCalledWith({ title: 'Paper Boats', lyrics: NAMED });
  });
});

describe('the work in the form survives the trip to the browser', () => {
  const typeTitle = (v: string) => fireEvent.change(screen.getByLabelText('Title'), { target: { value: v } });
  const title = () => (screen.getByLabelText('Title') as HTMLInputElement).value;

  it('changed elsewhere in the app since, with the same stamp: the kept work never puts the old values back (review 12-22)', () => {
    const now = { ...song, status: 'learning', bpm: 100 } as Song;
    const key = 'bw:form-draft:v1:song-editor:me:song-1';
    const keep = (d: Partial<ReturnType<typeof draftOf>>) =>
      localStorage.setItem(key, JSON.stringify({ value: keptEditOf(now, { ...draftOf(now), ...d }), savedAt: new Date().toISOString() }));
    keep({ lyrics: 'New words here' });
    const back = readKeptEdit(songEditorDraftKey('me', 'song-1'), { ...now, status: 'ready', bpm: 120 } as Song)!;
    expect(back.draft).toMatchObject({ lyrics: 'New words here', status: 'ready', bpm: '120' });
    expect(changedFields(back.loaded, back.draft)).toEqual(['lyrics']);
    // The same field changed in both places: the base stays the old one, so Save asks.
    keep({ lyrics: 'New words here' });
    expect(readKeptEdit(songEditorDraftKey('me', 'song-1'), { ...now, lyrics: '[Am]Other words' } as Song)!.loaded.lyrics).toBe(now.lyrics);
  });

  it('the editor: the phone closed the app, the same song opens with it', async () => {
    editor();
    typeTitle('Paper Boats (live)');
    cleanup();
    editor();
    expect(title()).toBe('Paper Boats (live)');
    fireEvent.click(within(document.querySelector('[data-kept-edit]') as HTMLElement).getByRole('button', { name: 'Discard' }));
    expect(title()).toBe('Paper Boats');
    cleanup();
    editor();
    expect(title()).toBe('Paper Boats');
    expect(document.querySelector('[data-kept-edit]')).toBeNull();
  });

  it('never for another song or another account', () => {
    editor();
    typeTitle('Paper Boats (live)');
    cleanup();
    editor({ id: 'song-2', title: 'Ferry Lights' } as Partial<Song>);
    expect(title()).toBe('Ferry Lights');
    cleanup();
    who.id = 'someone-else';
    editor();
    expect(title()).toBe('Paper Boats');
  });

  it("a bandmate's save meanwhile stays; a field we both changed keeps the old base, so Save asks", async () => {
    editor();
    typeTitle('Paper Boats (live)');
    cleanup();
    editor({ artist: 'The New Band', updated_at: 't2' } as Partial<Song>);
    expect(title()).toBe('Paper Boats (live)');
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('The New Band');
    cleanup();
    edit.save.mockResolvedValue({ saved: song });
    editor({ title: 'Paper Boats II', artist: 'The New Band', updated_at: 't3' } as Partial<Song>);
    expect(title()).toBe('Paper Boats (live)');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(edit.save.mock.calls[0][0].updated_at).toBe('t2');
  });

  it('the status not written after a bandmate’s words came in: Try again never puts the old words back (review 12-22)', async () => {
    const mine = { ...song, status: 'suggested', lyrics: 'Old words' } as Song;
    localStorage.setItem('bw:form-draft:v1:song-editor:me:song-1', JSON.stringify({ value: keptEditOf(mine, { ...draftOf(mine), status: 'learning' }), savedAt: new Date().toISOString() }));
    edit.save.mockResolvedValue({ saved: { ...mine, lyrics: 'A bandmate’s words', updated_at: 't2' } });
    render(<SongEditor song={mine} pane={false} step="lyrics" onDone={() => {}} onSaved={() => {}} onSetStatus={async () => false} liveV2={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalledTimes(2));
    const [base, draft] = edit.save.mock.calls[1];
    expect(changedFields(base, draft)).toEqual(['status']);
  });

  it('saved: nothing is left on the device', async () => {
    edit.save.mockImplementation(async (loaded: Song, d: { title: string }) => ({ saved: { ...loaded, title: d.title, updated_at: 't2' } }));
    const onDone = vi.fn();
    editor({}, { onDone });
    typeTitle('Paper Boats (live)');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    cleanup();
    expect(Object.keys(localStorage).filter((k) => k.includes('song-editor:'))).toEqual([]);
  });

  it('Add song: back with what was typed; Start over begins empty; Discard leaves nothing', async () => {
    const sheet = () => render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    const field = () => screen.getByLabelText(/song title/i) as HTMLInputElement;
    sheet();
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));
    fireEvent.change(field(), { target: { value: 'Paper Boats' } });
    fireEvent.change(screen.getByLabelText('Original artist'), { target: { value: 'The Test Band' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find lyrics' }));
    expect(new URL(link.open.mock.calls[0][0]).searchParams.get('q')).toBe('Paper Boats The Test Band lyrics');
    cleanup();
    sheet();
    expect(field().value).toBe('Paper Boats');
    expect((screen.getByLabelText('Original artist') as HTMLInputElement).value).toBe('The Test Band');
    await paste();
    fireEvent.click(screen.getByRole('button', { name: 'Use these lyrics' }));
    expect(words()).toBe(NAMED);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByRole('button', { name: /^Write it/ })).toBeTruthy();
    cleanup();
    sheet();
    expect(screen.getByRole('button', { name: /^Write it/ })).toBeTruthy();
  });
});

/* The independent review of 12-22. */
describe('nothing typed is lost', () => {
  const add = (over: Partial<React.ComponentProps<typeof AddSongSheet>> = {}) => render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} {...over} />);
  const field = () => screen.getByLabelText(/song title/i) as HTMLInputElement;
  const artist = () => screen.getByLabelText('Original artist') as HTMLInputElement;
  const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

  it('a song added from the picker: the same search finds it again', () => {
    add({ initialTitle: 'Harbor' });
    type(artist(), 'The Test Band');
    cleanup();
    add({ initialTitle: 'harbor' });
    expect(document.querySelector('[data-kept-song]')).toBeTruthy();
    expect(artist().value).toBe('The Test Band');
  });

  it('another song from the picker, saved or discarded, leaves the one that waits', async () => {
    add();
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));
    type(field(), 'Kept song');
    cleanup();
    const onSaved = vi.fn();
    add({ initialTitle: 'Other', onSaved });
    expect(field().value).toBe('Other');
    expect(document.querySelector('[data-kept-song]')).toBeNull();
    type(artist(), 'Someone');
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    cleanup();
    add();
    expect(field().value).toBe('Kept song');
  });

  it('typed and then emptied: nothing comes back', async () => {
    add();
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));
    type(field(), 'Abc');
    await new Promise((r) => setTimeout(r, 600));
    type(field(), '');
    cleanup();
    add();
    expect(document.querySelector('[data-kept-song]')).toBeNull();
  });

  it('closed while it was saving, and the save failed: it is still there; not while it is on its way', async () => {
    let fail = (_: { error: string }) => {};
    queue.create.mockImplementationOnce(() => new Promise((r) => (fail = r as typeof fail)));
    const Sheet = () => {
      const [open, setOpen] = React.useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>open again</button>
          <AddSongSheet open={open} onClose={() => setOpen(false)} bandId="band-1" isAdmin onSaved={() => {}} />
        </>
      );
    };
    render(<Sheet />);
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));
    type(field(), 'Paper Boats');
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(queue.create).toHaveBeenCalled());
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(screen.getByText('open again'));
    expect(document.querySelector('[data-kept-song]')).toBeNull();
    await React.act(async () => fail({ error: 'refused' }));
    cleanup();
    render(<Sheet />);
    expect(field().value).toBe('Paper Boats');
  });

  it('Undo puts back only what the import changed, not what was typed after', async () => {
    editor({ key: '' } as Partial<Song>);
    const sheet = await paste();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use these lyrics' }));
    type(screen.getByLabelText('Artist'), 'The New Band');
    fireEvent.click(within(document.querySelector('[data-lyrics-undo]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect(words()).toBe('');
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('The New Band');
  });

  it('corrected in the preview, then Back: the corrections are in the box', async () => {
    editor();
    const sheet = await paste();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit the words' }));
    type(within(sheet).getByRole('textbox', { name: 'Lyrics' }), '# Verse\nOnly this line');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Back' }));
    expect((within(sheet).getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement).value).toBe('# Verse\nOnly this line');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Preview' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use these lyrics' }));
    await gone();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the words' }));
    expect(words()).toBe('# Verse\nOnly this line');
  });

  it('a song with words shows the lyrics tools without another tap', () => {
    editor({ lyrics: 'Our own words' } as Partial<Song>);
    expect(screen.getByRole('button', { name: 'Paste lyrics' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'From a file' })).toBeTruthy();
  });

  it('only a picked file was lost: said once, then gone', () => {
    const key = 'bw:form-draft:v1:song-editor:me:song-1';
    localStorage.setItem(key, JSON.stringify({ value: { ...keptEditOf(song, draftOf(song)), fileLost: true }, savedAt: new Date().toISOString() }));
    editor();
    expect(document.querySelector('[data-kept-edit]')?.textContent).toContain('Choose the file again');
    // Typed since: a second close still remembers the file.
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'X' } });
    cleanup();
    expect(JSON.parse(localStorage.getItem(key)!).value.fileLost).toBe(true);
    localStorage.setItem(key, JSON.stringify({ value: { ...keptEditOf(song, draftOf(song)), fileLost: true }, savedAt: new Date().toISOString() }));
    editor();
    cleanup();
    editor();
    expect(document.querySelector('[data-kept-edit]')).toBeNull();
  });

  it('the import sheet says there is no signal too', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<ChordImportSheet open onClose={() => {}} onPick={() => {}} title="Paper Boats" initialTab="lyrics" />);
    fireEvent.click(screen.getByRole('button', { name: 'Find lyrics' }));
    expect(link.open).not.toHaveBeenCalled();
    expect(screen.getByText('No signal: the search needs it. You can still paste lyrics you copied.')).toBeTruthy();
  });
});
