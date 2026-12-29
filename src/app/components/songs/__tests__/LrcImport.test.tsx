import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/*
 * Owner, 12-22: a .lrc file has a time for each line, so Live lights them
 * without anyone tapping. The words go to the lyrics, the times to the sync
 * Live already uses; nothing made by hand is replaced without saying so.
 * Made-up words only.
 */
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
const band = { selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true };
vi.mock('@/lib/BandContext', () => ({ useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, profile: null }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => []) }));
const edit = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/songDraftSave', () => ({ saveSongDraft: edit.save }));
const queue = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/lib/offline/repertoireQueue', async (orig) => ({
  ...(await orig<object>()),
  createSongOrQueue: queue.create,
  findWaitingDuplicate: async () => null,
  findDuplicateNearby: async () => null,
}));
// jsdom's Blob has no arrayBuffer (every browser the app runs in has it).
Blob.prototype.arrayBuffer ??= function (this: Blob) {
  return new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(r.result as ArrayBuffer);
    r.readAsArrayBuffer(this);
  });
};
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SongEditor } from '../SongEditor';
import { AddSongSheet } from '../QuickAddSong';
import { timingFromBars } from '@/lib/lineTiming';
import type { Song } from '@/lib/services/songs';
import type { SongDraft } from '@/lib/songDraft';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

// Signed in, as the app says it to the offline queue (a song's save looks there first).
beforeEach(() => setOfflineQueueUser('me'));

const LRC = '[ti:Paper Boats]\n[ar:The Test Band]\n[length:3:05]\n[00:12.00]Lanterns on the water\n[00:14.00]Counting every train\n\n[00:18.00]Hold the light';
const WORDS = '# Verse 1\nLanterns on the water\nCounting every train\n\n# Verse 2\nHold the light';
const file = () => new File([LRC], 'paper-boats.lrc', { type: '' });
const song = { id: 'song-1', band_id: 'band-1', title: 'Paper Boats', artist: '', key: '', status: 'ready', lyrics: '', bpm: 120, updated_at: 't1' } as unknown as Song;
const editor = (over: Partial<Song> = {}) =>
  render(<SongEditor song={{ ...song, ...over } as Song} pane={false} step="lyrics" onDone={() => {}} onSaved={() => {}} onSetStatus={() => {}} liveV2={false} />);
const pickFile = async () => {
  fireEvent.click(screen.getAllByRole('button', { name: 'From a file' })[0]);
  const sheet = await screen.findByRole('dialog', { name: 'Import chords and lyrics' });
  fireEvent.change(sheet.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file()] } });
  await within(sheet).findByText('3 lines with their times: they light up by themselves.');
  return sheet;
};
const save = async (): Promise<SongDraft> => {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(edit.save).toHaveBeenCalled());
  return edit.save.mock.calls[0][1];
};

beforeEach(() => {
  edit.save.mockReset().mockResolvedValue({ saved: song });
  queue.create.mockReset().mockImplementation(async (row: object) => ({ song: { ...row, id: 'new-1' } }));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('a .lrc file in the song editor', () => {
  it('words and times in one tap; the empty artist is filled; Save hands both over', async () => {
    editor();
    const sheet = await pickFile();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use lyrics and times' }));
    expect(screen.getByText('The new lyrics are in, with their times.')).toBeTruthy();
    const d = await save();
    expect(d).toMatchObject({ lyrics: WORDS, artist: 'The Test Band', title: 'Paper Boats', lineTimes: { ms: [12000, 14000, 18000] } });
  });

  it('only the words: no times', async () => {
    editor();
    const sheet = await pickFile();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use only the words' }));
    expect(await save()).toMatchObject({ lyrics: WORDS, lineTimes: null });
  });

  it('the song has these words with its chords: only the times go in, Undo takes them back', async () => {
    const mine = '# Verse\n[Am]Lanterns on the [G]water\nCounting every train\n\n# Chorus\nHold the light';
    editor({ lyrics: mine });
    const sheet = await pickFile();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add only the times' }));
    fireEvent.click(within(document.querySelector('[data-lyrics-undo]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect((screen.queryByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    const again = await pickFile();
    fireEvent.click(within(again).getByRole('button', { name: 'Add only the times' }));
    expect(await save()).toMatchObject({ lyrics: mine, lineTimes: { ms: [12000, 14000, 18000] } });
  });

  it('says it before using them: lines timed by hand, a recording of another length', async () => {
    editor({ lyrics: WORDS, line_timing: timingFromBars(WORDS, [2, 2, 2], 4), audio_url: 'song-files/band-1/a.mp3', duration_seconds: 212 } as Partial<Song>);
    const sheet = await pickFile();
    expect(within(sheet).getByText('This song’s lines are timed already: the file’s times replace those.')).toBeTruthy();
    expect(within(sheet).getByText('The file is for a 3:05 recording, yours is 3:32: the lines may light at the wrong moment.')).toBeTruthy();
  });

  it('no BPM: asked in the preview, the times wait for it', async () => {
    editor({ bpm: undefined });
    const sheet = await pickFile();
    const use = within(sheet).getByRole('button', { name: 'Use lyrics and times' }) as HTMLButtonElement;
    expect(use.disabled).toBe(true);
    fireEvent.change(within(sheet).getByLabelText('BPM'), { target: { value: '98' } });
    fireEvent.click(use);
    expect(await save()).toMatchObject({ bpm: '98', lineTimes: { ms: [12000, 14000, 18000] } });
  });
});

describe('a .lrc file adds a song', () => {
  it('From a file: title, artist, words and, with the BPM, the timed lines', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    fireEvent.change(document.querySelector('[data-quick-add-file]') as HTMLInputElement, { target: { files: [file()] } });
    await waitFor(() => expect((screen.getByLabelText(/song title/i) as HTMLInputElement).value).toBe('Paper Boats'));
    const ask = document.querySelector('[data-times-need-bpm]') as HTMLElement;
    fireEvent.change(within(ask).getByLabelText('BPM'), { target: { value: '1' } });
    // Still there after the first digit.
    fireEvent.change(within(ask).getByLabelText('BPM'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(queue.create).toHaveBeenCalled());
    expect(queue.create.mock.calls[0][0]).toMatchObject({ artist: 'The Test Band', bpm: 120, lyrics: WORDS, line_timing: { at: [24, 28, 36], from: 'lrc' } });
  });

  it('the BPM taken away after the file came in: asked, not the times left out quietly (review 12-22)', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '120' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'From a file' })[0]);
    const sheet = await screen.findByRole('dialog', { name: 'Import chords and lyrics' });
    fireEvent.change(sheet.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file()] } });
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Use lyrics and times' }));
    expect(document.querySelector('[data-times-need-bpm]')).toBeNull();
    fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '' } });
    expect(document.querySelector('[data-times-need-bpm]')).toBeTruthy();
  });

  it('with no BPM the song is added with its words only', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    fireEvent.change(document.querySelector('[data-quick-add-file]') as HTMLInputElement, { target: { files: [file()] } });
    await waitFor(() => expect(document.querySelector('[data-times-need-bpm]')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(queue.create).toHaveBeenCalled());
    expect(queue.create.mock.calls[0][0]).not.toHaveProperty('line_timing');
  });
});

describe('second review, 12-22', () => {
  const pick = async (text: string) => {
    fireEvent.click(screen.getAllByRole('button', { name: 'From a file' })[0]);
    const sheet = await screen.findByRole('dialog', { name: 'Import chords and lyrics' });
    fireEvent.change(sheet.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File([text], 'a.lrc', { type: '' })] } });
    await waitFor(() => expect(sheet.querySelector('[data-lyrics-preview]')).toBeTruthy());
    return sheet;
  };
  const addFile = (text = LRC) => fireEvent.change(document.querySelector('[data-quick-add-file]') as HTMLInputElement, { target: { files: [new File([text], 'a.lrc', { type: '' })] } });

  it('M4: lines timed by hand on lyrics stored the old way (chords on their own line): said too', async () => {
    const old = 'C    G\nLanterns on the water\nCounting every train\n\nHold the light';
    editor({ lyrics: old, line_timing: timingFromBars(old, [0, 2, 2, 2], 4) } as Partial<Song>);
    expect(within(await pickFile()).getByText('This song’s lines are timed already: the file’s times replace those.')).toBeTruthy();
  });

  it('a file whose times can’t be used says it', async () => {
    editor();
    const sheet = await pick('[00:00.00]one a\n[00:00.00]two b\n[00:00.00]three c');
    expect(within(sheet).getByText('This file’s times can’t be used: only the words come in.')).toBeTruthy();
  });

  it('M5: adding a song, another length is said there too', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    addFile();
    await waitFor(() => expect(document.querySelector('[data-times-need-bpm]')).toBeTruthy());
    expect(document.querySelector('[data-times-other-length]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    const length = screen.getByLabelText(/^(length|duration)/i);
    fireEvent.change(length, { target: { value: '3:32' } });
    fireEvent.blur(length);
    await waitFor(() => expect(document.querySelector('[data-times-other-length]')).toBeTruthy());
    expect(document.querySelector('[data-times-other-length]')!.textContent).toContain('The file is for a 3:05 recording, yours is 3:32');
  });

  it('adding a song: Undo takes back what the wrong file named too', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    addFile();
    await waitFor(() => expect((screen.getByLabelText(/song title/i) as HTMLInputElement).value).toBe('Paper Boats'));
    fireEvent.click(within(document.querySelector('[data-lyrics-undo]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect((screen.getByLabelText(/song title/i) as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText(/original artist/i) as HTMLInputElement).value).toBe('');
  });
});


describe('lines left out of a text file picked in Quick Add', () => {
  it('are said, as in the paste sheets', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} />);
    const text = 'Title: Harbor\nArtist: The Invented Kites\n\nfirst invented line';
    fireEvent.change(document.querySelector('[data-quick-add-file]') as HTMLInputElement, { target: { files: [new File([text], 'harbor.txt', { type: 'text/plain' })] } });
    expect(await screen.findByText('Left out, not part of the words: Title: Harbor · Artist: The Invented Kites')).toBeTruthy();
  });
});
