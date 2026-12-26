import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/*
 * Dec 20 feedback, block 3: the song editor opens IN the song page (case 34),
 * Easy and Expert share one draft (35, 36), one Save writes everything
 * (41), its error sits right above it (42), and a bandmate's save meanwhile
 * comes back as a choice (251). It replaces the per-section sheets of 12-15;
 * the data bugs those sheets fixed are pinned here again (a link recording and
 * a Spotify track visible and removable, a link over an uploaded score said
 * before the save, long lyrics never cut).
 */
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
const band = vi.hoisted(() => ({
  selectedBand: {
    id: 'band-1',
    name: 'Velvet Static',
    members: [{ user_id: 'marta', is_active: true, stage_name: null, profile: { full_name: 'Marta C.' } }],
  },
  isAdmin: true,
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
vi.mock('@/lib/services/songs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/songs')>()),
  getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })),
  getBandGenres: vi.fn(async () => []),
}));
const live = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/liveV2', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/liveV2')>()),
  useLiveV2: () => live.on,
}));
vi.mock('@/lib/services/lineTimings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/lineTimings')>()),
  loadLineSync: vi.fn(async () => ({ source: null })),
}));
const edit = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/songDraftSave', () => ({ saveSongDraft: edit.save }));
const files = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(async () => {}) }));
vi.mock('@/lib/services/songFiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/songFiles')>()),
  uploadSongFile: files.upload,
  removeSongFiles: files.remove,
  prepareSongFile: async (file: File) => ({ file, error: null }),
}));

import { OPEN_SONG_SECTION, SongPage, type SongPageProps } from '../SongPage';
import type { Song } from '@/lib/services/songs';
import type { SongDraft } from '@/lib/songDraft';
import { APP_TOAST_EVENT } from '@/lib/appToast';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

// Signed in, as the app says it to the offline queue (a song's save looks there first).
beforeEach(() => setOfflineQueueUser('me'));

const song = {
  id: 'song-1',
  band_id: 'band-1',
  title: 'Brooklyn Nights',
  artist: 'Velvet Static',
  key: 'Bb',
  bpm: 96,
  time_signature: '4/4',
  count_in_bars: 1,
  duration_seconds: 214,
  status: 'ready',
  priority: 'normal',
  lyrics: '[Bb]Lights on the [F]bridge',
  notes: 'Watch the ending\nChords: https://tabs.example.com/brooklyn',
  audio_url: 'https://drive.example.com/brooklyn-demo',
  spotify_id: '4uLU6hMCjMI75M1A2tKUQC',
  chart_url: null,
  youtube_url: null,
  updated_at: 't1',
} as unknown as Song;

const props = (over: Partial<SongPageProps> = {}): SongPageProps => ({
  song,
  isAdmin: true,
  pane: false,
  onClose: vi.fn(),
  onPlay: vi.fn(),
  onOpenChart: vi.fn(),
  onSuggestChange: vi.fn(),
  onSetStatus: vi.fn(),
  onDelete: vi.fn(),
  onOpenExternal: vi.fn(),
  ...over,
});

const openEditor = async (mode: 'Easy' | 'Expert' = 'Easy') => {
  fireEvent.click(within(screen.getByTestId('song-page')).getByRole('button', { name: 'Editor' }));
  const editor = await screen.findByTestId('song-editor');
  fireEvent.click(within(screen.getByRole('group', { name: 'Editor mode' })).getByRole('button', { name: mode }));
  return editor;
};
const tab = (name: string) => fireEvent.click(within(screen.getByRole('tablist', { name: 'Editor sections' })).getByRole('tab', { name }));
const saveButton = () => screen.getByRole('button', { name: 'Save' });
const lastDraft = (): SongDraft => edit.save.mock.calls[edit.save.mock.calls.length - 1][1];

afterEach(() => {
  cleanup();
  edit.save.mockReset();
  files.upload.mockReset();
  files.remove.mockClear();
  live.on = false;
  localStorage.clear();
});

describe('one editor in the page (cases 34, 35, 36)', () => {
  it('Easy: title, artist, lyrics and chords with the hint, the recording, one Save', async () => {
    render(<SongPage {...props()} />);
    const editor = await openEditor('Easy');
    expect(within(editor).getByLabelText('Title')).toBeTruthy();
    expect(within(editor).getByLabelText('Artist')).toBeTruthy();
    const words = within(editor).getByRole('group', { name: 'Lyrics and chords' });
    expect(words.textContent).toContain('Tap a word to add a chord');
    expect(within(editor).getByTestId('slot-recording')).toBeTruthy();
    expect(within(editor).getAllByRole('button', { name: 'Save' })).toHaveLength(1);
    // BPM lives in Timing only: one place per datum.
    expect(within(editor).queryByLabelText('BPM')).toBeNull();
  });

  it('Expert has Words · Chords · Structure · Voices · Timing; Easy ⇄ Expert keeps the draft', async () => {
    render(<SongPage {...props()} />);
    const editor = await openEditor('Easy');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn Nights (Live)' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Editor mode' })).getByRole('button', { name: 'Expert' }));
    const tabs = within(screen.getByRole('tablist', { name: 'Editor sections' })).getAllByRole('tab').map((x) => x.textContent);
    expect(tabs).toEqual(['Words', 'Chords', 'Structure', 'Voices', 'Timing']);
    expect((within(editor).getByLabelText('Title') as HTMLInputElement).value).toBe('Brooklyn Nights (Live)');
    tab('Structure');
    const rows = within(screen.getByRole('list', { name: 'Structure' })).getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    // Its chords spelled out, one after the other.
    expect(rows[0].textContent).toContain('· Bb F');
    fireEvent.click(within(screen.getByRole('group', { name: 'Editor mode' })).getByRole('button', { name: 'Easy' }));
    expect((within(editor).getByLabelText('Title') as HTMLInputElement).value).toBe('Brooklyn Nights (Live)');
  });

  it('X with changes asks; Discard goes back to the song with nothing written', async () => {
    render(<SongPage {...props()} />);
    const editor = await openEditor('Easy');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back to the song' }));
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Brooklyn Nights' })).toBeTruthy();
    expect(edit.save).not.toHaveBeenCalled();
  });

  it('Save goes back to the song with it saved', async () => {
    edit.save.mockImplementation(async (_l: Song, d: SongDraft) => ({ saved: { ...song, title: d.title, updated_at: 't2' } }));
    const onSaved = vi.fn();
    render(<SongPage {...props({ onSaved })} />);
    const editor = await openEditor('Easy');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn Nights (Live)' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull());
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ title: 'Brooklyn Nights (Live)' }));
  });
});

describe('the status chips (shot check, 12-21)', () => {
  it('the chosen status shows one check, not two', async () => {
    render(<SongPage {...props()} />);
    const editor = await openEditor('Expert');
    tab('Words');
    const chosen = within(within(editor).getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Ready' });
    expect(chosen.querySelectorAll('svg')).toHaveLength(1);
  });
});

describe('Timing: one Save for tempo, meter and count-in (case 41)', () => {
  it('values set, another tab and back: all three written by the one Save', async () => {
    edit.save.mockImplementation(async () => ({ saved: song }));
    render(<SongPage {...props()} />);
    await openEditor('Expert');
    tab('Timing');
    fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '133' } });
    fireEvent.click(screen.getByRole('button', { name: 'Time signature 6/8' }));
    fireEvent.click(screen.getByRole('button', { name: '2 bars' }));
    tab('Words');
    tab('Timing');
    expect((screen.getByLabelText('BPM') as HTMLInputElement).value).toBe('133');
    fireEvent.click(saveButton());
    await waitFor(() => expect(edit.save).toHaveBeenCalledTimes(1));
    expect(lastDraft()).toMatchObject({ bpm: '133', timeSignature: '6/8', countInBars: 2 });
  });
});

describe('no signal (partner, Dec 23)', () => {
  const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
  const queue = () => JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]') as { type: string; payload: any }[];
  const toasts: string[] = [];
  const hear = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
  beforeEach(() => {
    localStorage.removeItem('bw:offline_queue:me');
    toasts.length = 0;
    window.addEventListener(APP_TOAST_EVENT, hear);
  });
  afterEach(() => {
    setOnline(true);
    localStorage.removeItem('bw:offline_queue:me');
    window.removeEventListener(APP_TOAST_EVENT, hear);
  });

  it('Save keeps it on the phone, says so, and goes back to the song', async () => {
    edit.save.mockClear();
    render(<SongPage {...props()} />);
    const editor = await openEditor('Easy');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn' } });
    setOnline(false);
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull());
    expect(edit.save).not.toHaveBeenCalled();
    expect(queue()).toHaveLength(1);
    expect(queue()[0]).toMatchObject({ type: 'edit_song', payload: { songId: 'song-1', bandId: 'band-1', draft: { title: 'Brooklyn' }, base: { title: 'Brooklyn Nights' } } });
    expect(toasts).toEqual(['Saved on this device, sent when you’re back online.']);
  });

  it('the save that never answers: 4 s, then the same, never a closed form', async () => {
    edit.save.mockImplementationOnce(() => new Promise(() => {}));
    render(<SongPage {...props()} />);
    const editor = await openEditor('Easy');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull(), { timeout: 6000 });
    expect(queue()).toHaveLength(1);
    expect(toasts[0]).toContain('No answer from the server. Saved on this device');
  }, 10_000);
});

describe('a failed save (case 42)', () => {
  it('says so right above Save, keeps the editor open, Try again saves', async () => {
    // (A lost connection is no failure any more: it waits on the phone, see the offline block.)
    edit.save.mockRejectedValueOnce(new Error('duplicate key value')).mockImplementation(async () => ({ saved: { ...song, title: 'Brooklyn' } }));
    render(<SongPage {...props()} />);
    const editor = await openEditor('Easy');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn' } });
    fireEvent.click(saveButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Not saved. Nothing is lost.');
    expect(alert.textContent).not.toContain('duplicate key');
    // Right above Save, in its bar.
    expect(alert.compareDocumentPosition(saveButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('song-editor')).toBeTruthy();
    expect((within(editor).getByLabelText('Title') as HTMLInputElement).value).toBe('Brooklyn');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull());
  });

  it('the status not written (storage full): the error, and the editor stays', async () => {
    edit.save.mockImplementation(async () => ({ saved: song }));
    const onSetStatus = vi.fn(async () => false);
    render(<SongPage {...props({ onSetStatus })} />);
    await openEditor('Expert');
    fireEvent.click(screen.getByRole('button', { name: 'Learning' }));
    fireEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toContain('Not saved. Nothing is lost.');
    expect(onSetStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 'song-1' }), 'learning', { quiet: true });
    expect(screen.getByTestId('song-editor')).toBeTruthy();
  });
});

describe('what Save says about the line timing (case 40, review 12-21)', () => {
  const toasts: string[] = [];
  const heard = (e: Event) => void toasts.push((e as CustomEvent<{ message: string }>).detail.message);
  const type = (lyrics: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Lyrics' }), { target: { value: lyrics } });
  beforeEach(() => {
    toasts.length = 0;
    window.addEventListener(APP_TOAST_EVENT, heard);
  });
  afterEach(() => window.removeEventListener(APP_TOAST_EVENT, heard));

  it('a chord row added: the line to tap again is named, not just "Chords saved"', async () => {
    const opened = { ...song, lyrics: '# Verse\n[Bb]Lights on the [F]bridge' } as Song;
    // Before the section's header the row stands alone: a line of its own to tap.
    const lyrics = `[C] [G] [Am] [F]\n${opened.lyrics}`;
    edit.save.mockImplementation(async () => ({ saved: { ...opened, lyrics }, timing: { kept: true, retap: [0] } }));
    render(<SongPage {...props({ song: opened })} />);
    await openEditor('Expert');
    tab('Words');
    type(lyrics);
    fireEvent.click(saveButton());
    await waitFor(() => expect(toasts).toContain('Saved. Line 1 · Tap its time again'));
  });

  it('a chord row over a line: nothing to tap, so "Chords saved"', async () => {
    const lyrics = '[C] [G] [Am] [F]\n[Bb]Lights on the [F]bridge';
    edit.save.mockImplementation(async () => ({ saved: { ...song, lyrics }, timing: { kept: true, retap: [0] } }));
    render(<SongPage {...props()} />);
    await openEditor('Expert');
    tab('Words');
    type(lyrics);
    fireEvent.click(saveButton());
    await waitFor(() => expect(toasts).toEqual(['Chords saved']));
  });

  it('the words saved but the status not: Try again still names the line', async () => {
    const lyrics = '[Bb]Lights on the [F]bridge\nOne more line';
    edit.save.mockImplementation(async (_loaded: Song, d: SongDraft) => (d.lyrics === lyrics && edit.save.mock.calls.length === 1 ? { saved: { ...song, lyrics }, timing: { kept: true, retap: [1] } } : { saved: { ...song, lyrics } }));
    const onSetStatus = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    render(<SongPage {...props({ onSetStatus })} />);
    await openEditor('Expert');
    tab('Words');
    type(lyrics);
    fireEvent.click(screen.getByRole('button', { name: 'Learning' }));
    fireEvent.click(saveButton());
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(toasts).toContain('Saved. Line 2 · Tap its time again'));
  });
});

describe('two admins (case 251)', () => {
  it('Save from "Save your changes?" meets a conflict: the editor stays, with the choice and my words (review r2 H1)', async () => {
    const theirs = { ...song, notes: 'Start on the bass', updated_at: 't2' } as Song;
    edit.save.mockImplementationOnce(async (_l: Song, d: SongDraft) => ({
      conflict: { theirs, draft: d, by: 'marta', conflicts: [{ field: 'bandNotes', mine: d.bandNotes, theirs: 'Start on the bass' }] },
    }));
    render(<SongPage {...props()} />);
    await openEditor('Expert');
    fireEvent.change(screen.getByLabelText('Band notes'), { target: { value: 'Slow intro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back to the song' }));
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('dialog', { name: 'Marta C. changed these notes' })).toBeTruthy();
    expect(screen.getByTestId('song-editor')).toBeTruthy();
    expect((screen.getByLabelText('Band notes') as HTMLTextAreaElement).value).toBe('Slow intro');
  });

  it('both changed the notes: names who, shows both, Keep both saves theirs then mine', async () => {
    const theirs = { ...song, notes: 'Start on the bass\nChords: https://tabs.example.com/brooklyn', updated_at: 't2' } as Song;
    edit.save
      .mockImplementationOnce(async (_l: Song, d: SongDraft) => ({
        conflict: { theirs, draft: d, by: 'marta', conflicts: [{ field: 'bandNotes', mine: d.bandNotes, theirs: 'Start on the bass' }] },
      }))
      .mockImplementation(async (_l: Song, d: SongDraft) => ({ saved: { ...theirs, notes: d.bandNotes } }));
    render(<SongPage {...props()} />);
    await openEditor('Expert');
    fireEvent.change(screen.getByLabelText('Band notes'), { target: { value: 'Slow intro' } });
    fireEvent.click(saveButton());
    const sheet = await screen.findByRole('dialog', { name: 'Marta C. changed these notes' });
    expect(within(sheet).getByText('Yours')).toBeTruthy();
    expect(within(sheet).getByText('Marta C.’s')).toBeTruthy();
    expect(sheet.textContent).toContain('Slow intro');
    expect(sheet.textContent).toContain('Start on the bass');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep both' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalledTimes(2));
    expect(edit.save.mock.calls[1][0]).toMatchObject({ updated_at: 't2' });
    expect(lastDraft().bandNotes).toBe('Start on the bass\nSlow intro');
  });
});

describe('placing chords in the editor (review r1 M1, M3)', () => {
  it('JSON lyrics: the words show, not the JSON; opening changes nothing; a chord saves on the word', async () => {
    edit.save.mockImplementation(async (l: Song) => ({ saved: l }));
    render(<SongPage {...props({ song: { ...song, lyrics: '{"lines":["Hello again"]}' } as Song })} />);
    const editor = await openEditor('Easy');
    expect(editor.textContent).not.toContain('"lines"');
    // Nothing changed yet: Save is off.
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(editor).getByRole('button', { name: 'Hello' }));
    fireEvent.change(screen.getByLabelText('New chord'), { target: { value: 'C' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(lastDraft().lyrics).toBe('[C]Hello again');
  });

  it('words typed after a chord: Undo has nothing left to put back over them', async () => {
    render(<SongPage {...props()} />);
    const editor = await openEditor('Easy');
    fireEvent.click(within(editor).getByRole('button', { name: 'on' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Chords of the song' })).getByRole('button', { name: /^F$/ }));
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(editor).getByRole('button', { name: 'Edit the words' }));
    fireEvent.change(within(editor).getByRole('textbox', { name: 'Lyrics' }), { target: { value: '[Bb]Lights [F]on the [F]bridge tonight' } });
    fireEvent.click(within(editor).getByRole('button', { name: 'Place chords' }));
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('typing the words of a song that has none (hub, 12-23)', () => {
  it('Easy: the same box stays while typing, then Place chords shows the words', async () => {
    render(<SongPage {...props({ song: { ...song, lyrics: '' } as Song })} />);
    const editor = await openEditor('Easy');
    const box = within(editor).getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
    box.focus();
    fireEvent.change(box, { target: { value: 'M' } });
    expect(within(editor).getByRole('textbox', { name: 'Lyrics' })).toBe(box);
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: 'Morning on the river' } });
    expect(box.isConnected).toBe(true);
    expect(box.value).toBe('Morning on the river');
    fireEvent.click(within(editor).getByRole('button', { name: 'Place chords' }));
    expect(within(editor).getByRole('button', { name: 'Morning' })).toBeTruthy();
  });

  it('words typed in Expert leave Easy on the chords, as before', async () => {
    render(<SongPage {...props({ song: { ...song, lyrics: '' } as Song })} />);
    const editor = await openEditor('Expert');
    fireEvent.click(within(editor).getByRole('tab', { name: 'Words' }));
    fireEvent.change(within(editor).getByRole('textbox', { name: 'Lyrics' }), { target: { value: 'Morning on the river' } });
    fireEvent.click(within(within(editor).getByRole('group', { name: 'Editor mode' })).getByRole('button', { name: 'Easy' }));
    expect(within(editor).getByRole('button', { name: 'Morning' })).toBeTruthy();
  });
});

describe('a conflict while a file is picked (review r1 H1)', () => {
  it('the upload made for the failed save is removed, and the picked file goes up again with the choice', async () => {
    const take = new File(['x'], 'brooklyn-take.m4a', { type: 'audio/mp4' });
    files.upload.mockResolvedValueOnce({ ref: 'sb://song-files/band-1/u1-brooklyn-take.m4a', error: null }).mockResolvedValueOnce({ ref: 'sb://song-files/band-1/u2-brooklyn-take.m4a', error: null });
    const theirs = { ...song, title: 'Brooklyn Nights (Marta)', updated_at: 't2' } as Song;
    edit.save
      .mockImplementationOnce(async (_l: Song, d: SongDraft) => ({
        conflict: { theirs, draft: d, by: 'marta', conflicts: [{ field: 'title', mine: d.title, theirs: theirs.title }] },
      }))
      .mockImplementation(async (_l: Song, d: SongDraft) => ({ saved: { ...theirs, title: d.title, audio_url: d.audio.ref } }));
    render(<SongPage {...props()} />);
    const editor = await openEditor('Expert');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn Nights (Live)' } });
    fireEvent.change(editor.querySelector('[data-files-input]') as HTMLInputElement, { target: { files: [take] } });
    await waitFor(() => expect(within(editor).getByText('brooklyn-take.m4a')).toBeTruthy());
    fireEvent.click(saveButton());
    const sheet = await screen.findByRole('dialog', { name: 'Marta C. changed this song' });
    expect(files.remove).toHaveBeenCalledWith(['sb://song-files/band-1/u1-brooklyn-take.m4a']);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use mine' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalledTimes(2));
    expect(files.upload).toHaveBeenCalledTimes(2);
    expect(lastDraft().audio.ref).toBe('sb://song-files/band-1/u2-brooklyn-take.m4a');
    expect(lastDraft().title).toBe('Brooklyn Nights (Live)');
  });
});

describe('Files in Words: what is there is visible and removable', () => {
  it('the link recording, the Spotify track and the chords link are there, and their removal is saved', async () => {
    edit.save.mockImplementation(async () => ({ saved: { ...song, audio_url: null, spotify_id: null } }));
    render(<SongPage {...props()} />);
    const editor = await openEditor('Expert');
    const files = within(editor).getByRole('region', { name: 'Files' });
    const recording = within(files).getByLabelText('Recording link') as HTMLInputElement;
    expect(recording.value).toBe('https://drive.example.com/brooklyn-demo');
    const spotify = within(files).getByLabelText('Spotify') as HTMLInputElement;
    expect(spotify.value).toBe('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
    fireEvent.click(within(within(files).getByTestId('slot-recording')).getByRole('button', { name: 'Remove the link' }));
    fireEvent.change(spotify, { target: { value: '' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(lastDraft().audio).toMatchObject({ link: '', ref: null, file: null });
    expect(lastDraft().spotify).toBe('');
    // The chords link stays (round trip through the band notes).
    expect(lastDraft().chordsUrl).toBe('https://tabs.example.com/brooklyn');
  });

  it('case 50: with no recording, Easy lists the four ways; each opens its own field, saved in its own place', async () => {
    render(<SongPage {...props({ song: { ...song, audio_url: undefined, youtube_url: undefined, spotify_id: undefined } as Song })} />);
    const editor = await openEditor('Easy');
    const ways = () => within(editor).queryByRole('group', { name: 'Add a recording' });
    expect(within(ways()!).getAllByRole('button').map((b) => b.textContent)).toEqual(['Upload a file', 'Dropbox or Drive linkFollows the lyrics', 'YouTubeVideo stays visible', 'SpotifyIts own player']);
    expect(within(editor).queryByLabelText('YouTube video')).toBeNull();
    fireEvent.click(within(ways()!).getByRole('button', { name: /^YouTube/ }));
    fireEvent.change(within(editor).getByLabelText('YouTube video'), { target: { value: 'https://youtu.be/abcdefghijk' } });
    fireEvent.click(within(ways()!).getByRole('button', { name: /^Dropbox/ }));
    fireEvent.change(within(editor).getByLabelText('Recording link'), { target: { value: 'https://www.dropbox.com/s/x/take.mp3?dl=0' } });
    // A recording is there: the list gives way to it.
    expect(ways()).toBeNull();
    fireEvent.click(saveButton());
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(lastDraft().youtubeUrl).toBe('https://youtu.be/abcdefghijk');
    expect(lastDraft().audio.link).toBe('https://www.dropbox.com/s/x/take.mp3?dl=0');
  });

  it('a score link over an uploaded score says it replaces it, before the save', async () => {
    render(<SongPage {...props({ song: { ...song, chart_url: 'sb://song-files/band-1/chart.pdf' } as Song })} />);
    const editor = await openEditor('Expert');
    const slot = within(editor).getByTestId('slot-score');
    expect(within(slot).getByRole('button', { name: 'Replace score' })).toBeTruthy();
    fireEvent.click(within(slot).getByRole('button', { name: 'Or paste a link' }));
    fireEvent.change(within(slot).getByLabelText('Sheet music link'), { target: { value: 'https://charts.example.com/brooklyn.pdf' } });
    expect(within(slot).getByRole('status').textContent).toBe('The link replaces the uploaded file when you save.');
  });
});

// Audit 09 #7, kept from the old song form: long lyrics are never cut.
describe('long lyrics are never cut', () => {
  it('too long: says so, saves nothing, keeps every character in the field', async () => {
    render(<SongPage {...props()} />);
    const editor = await openEditor('Expert');
    const long = 'Brooklyn nights, the bridge in lights\n'.repeat(700);
    const field = within(editor).getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: long } });
    fireEvent.click(saveButton());
    expect((await screen.findAllByText(/The lyrics are too long to save/)).length).toBeGreaterThan(0);
    expect(edit.save).not.toHaveBeenCalled();
    expect(field.value).toBe(long);
  });

  it('a song whose stored lyrics are over the limit still saves its title', async () => {
    edit.save.mockImplementation(async () => ({ saved: { ...song, title: 'Brooklyn Nights (Live)' } }));
    render(<SongPage {...props({ song: { ...song, lyrics: 'x'.repeat(25000) } as Song })} />);
    const editor = await openEditor('Expert');
    fireEvent.change(within(editor).getByLabelText('Title'), { target: { value: 'Brooklyn Nights (Live)' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(lastDraft().title).toBe('Brooklyn Nights (Live)');
  });
});

describe('deep links open the editor at the step', () => {
  it('the chord editor’s "Add the lyrics": the editor on the lyrics', async () => {
    render(<SongPage {...props()} />);
    act(() => {
      window.dispatchEvent(new CustomEvent(OPEN_SONG_SECTION, { detail: { id: 'song-1', step: 'lyrics' } }));
    });
    const editor = await screen.findByTestId('song-editor');
    expect(within(editor).getByRole('group', { name: 'Lyrics and chords' })).toBeTruthy();
  });

  it('openAt Timing: Expert on Timing', async () => {
    render(<SongPage {...props({ openAt: { id: 'song-1', step: 'tempo' } })} />);
    await screen.findByTestId('song-editor');
    expect(within(screen.getByRole('tablist', { name: 'Editor sections' })).getByRole('tab', { name: 'Timing' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText('BPM')).toBeTruthy();
  });

  it('members: no editor, the page stays', () => {
    render(<SongPage {...props({ isAdmin: false })} />);
    act(() => {
      window.dispatchEvent(new CustomEvent(OPEN_SONG_SECTION, { detail: { id: 'song-1', step: 'lyrics' } }));
    });
    expect(screen.queryByTestId('song-editor')).toBeNull();
  });
});
