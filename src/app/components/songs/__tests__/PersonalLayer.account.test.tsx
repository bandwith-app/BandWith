import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';

// Audit 09 #1: a private note left open, then another account signs in on
// the same browser (sign-out and sign-in in another tab): the app comes back
// without a reload and must not show the first account's note.
// Made-up song and notes (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const auth = vi.hoisted(() => ({ userId: 'user-a' as string | null }));
vi.mock('@/lib/AuthContext', () => ({
  useOptionalAuth: () => (auth.userId ? { user: { id: auth.userId } } : { user: null }),
}));
const notes = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/services/personalLayer', () => ({
  addPersonalFile: vi.fn(),
  deletePersonalFile: vi.fn(),
  deletePersonalNote: vi.fn(),
  markMyNotesInfoSeen: vi.fn(),
  myNotesInfoSeen: () => true,
  savePersonalNote: notes.save,
  usePersonalLayer: () => ({ notes: [], files: [] }),
  useShowMyNotes: () => [true, vi.fn()] as const,
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn(), SONG_FILE_ACCEPT: '*/*', songFileAccept: () => '*/*', prepareSongFile: vi.fn() }));
vi.mock('@/lib/services/songSuggestions', () => ({ openSuggestChange: vi.fn() }));

import { openNoteFor, PersonalLayerSheets } from '../PersonalLayer';
import { runGuarded } from '@/lib/unsavedGuard';

const song = { id: 's1', band_id: 'b1', title: 'Hudson Line', lyrics: '# Verse 1\nUptown lights' };
const note = {
  id: 'n1',
  song_id: 's1',
  anchor: { type: 'song' as const },
  body: 'My cue: watch the drummer before the bridge',
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
};

afterEach(() => {
  cleanup();
  auth.userId = 'user-a';
});

describe('My notes: an open note belongs to the account that opened it', () => {
  it('the next account to sign in does not see it', () => {
    auth.userId = 'user-a';
    const first = render(<PersonalLayerSheets />);
    act(() => openNoteFor(song, null, note as never));
    expect(screen.getByDisplayValue(note.body)).toBeTruthy();

    // Signed out in another tab: the signed-in app goes away…
    first.unmount();
    auth.userId = null;
    // …and comes back for another account, without a reload.
    auth.userId = 'user-b';
    render(<PersonalLayerSheets />);
    expect(screen.queryByDisplayValue(note.body)).toBeNull();
    expect(screen.queryByText(/hudson line/i)).toBeNull();
  });

  it('the same account still finds its note after the app comes back', () => {
    const first = render(<PersonalLayerSheets />);
    act(() => openNoteFor(song, null, note as never));
    first.unmount();
    render(<PersonalLayerSheets />);
    expect(screen.getByDisplayValue(note.body)).toBeTruthy();
  });

  // Round 2 (Codex B1): the save is still running when the account changes.
  it('a save that finishes after another account signed in shows that account nothing', async () => {
    let finish: (v: { error: null; queued: boolean }) => void = () => {};
    notes.save.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const first = render(<PersonalLayerSheets />);
    const onLine = { ...note, anchor: { type: 'line' as const, line: 'v1-1', occ: 1 } };
    act(() => openNoteFor(song, { key: 'v1-1', occ: 1, text: 'Uptown lights' } as never, onLine as never));
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));

    first.unmount();
    auth.userId = 'user-b';
    render(<PersonalLayerSheets />);
    await act(async () => finish({ error: null, queued: false }));
    expect(screen.queryByText(/note saved/i)).toBeNull();
    expect(screen.queryByText(/uptown lights/i)).toBeNull();
  });

  it('the same account still sees where its note went', async () => {
    let finish: (v: { error: null; queued: boolean }) => void = () => {};
    notes.save.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    render(<PersonalLayerSheets />);
    act(() => openNoteFor(song, null, note as never));
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
    // Round 3: the save names the account that tapped it (checked against the session).
    expect(notes.save.mock.calls[notes.save.mock.calls.length - 1]?.[4]).toBe('user-a');
    await act(async () => finish({ error: null, queued: false }));
    expect(screen.getByText(/note saved on the whole song/i)).toBeTruthy();
  });
});

// Audit Dec 22 (M1): a notification tapped over the note closed it with the words changed.
describe('My notes: another page opened over a changed note', () => {
  const change = () => {
    render(<PersonalLayerSheets />);
    act(() => openNoteFor(song, null, note as never));
    fireEvent.change(screen.getByDisplayValue(note.body), { target: { value: 'My cue: watch Marta' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(screen.getByText('Save your changes?')).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
    return go;
  };

  it('Save saves the note, then goes', async () => {
    notes.save.mockResolvedValueOnce({ error: null, queued: false });
    const go = change();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
    expect(notes.save.mock.calls[notes.save.mock.calls.length - 1]?.[2]).toBe('My cue: watch Marta');
    expect(go).toHaveBeenCalledTimes(1);
    expect(screen.queryByDisplayValue('My cue: watch Marta')).toBeNull();
  });

  it('not saved: the question stays with the reason, nothing goes', async () => {
    notes.save.mockResolvedValueOnce({ error: new Error('boom'), queued: false });
    const go = change();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
    expect(go).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Couldn’t save the note/).length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('My cue: watch Marta')).toBeTruthy();
  });
});

// Opus review of the final audit fixes: the first try may have landed, its answer lost.
describe('My notes: a new note saved again', () => {
  it('has the same id at each try, and another one the next time', async () => {
    const id = () => notes.save.mock.calls[notes.save.mock.calls.length - 1]?.[5];
    const save = () => act(async () => fireEvent.click(screen.getByRole('button', { name: /^save/i })));
    render(<PersonalLayerSheets />);
    act(() => openNoteFor(song, null));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Capo 2' } });
    notes.save.mockResolvedValueOnce({ error: new Error('no room') });
    await save();
    const first = id();
    expect(first).toBeTruthy();
    notes.save.mockResolvedValueOnce({ error: null });
    await save();
    expect(id()).toBe(first);
    act(() => openNoteFor(song, null));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Capo 3' } });
    notes.save.mockResolvedValueOnce({ error: null });
    await save();
    expect(id()).not.toBe(first);
  });
});
