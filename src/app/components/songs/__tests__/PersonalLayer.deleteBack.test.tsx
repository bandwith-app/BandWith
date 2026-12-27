/**
 * Case 62 (12-20 feedback, L-B9): one tap on Delete removed my only copy of a
 * private note, with no question and no Undo; a tap outside with new text
 * dropped it. Now the note goes with "Note deleted · Undo", and closing with
 * changed text asks first.
 * Case 63 (N26): while picking the line for a note, Back closed the whole
 * lyrics. Now Back (Android, browser, Esc) cancels only the picking.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

const svc = vi.hoisted(() => ({
  savePersonalNote: vi.fn(async (..._a: unknown[]) => ({ error: null as unknown })),
  deletePersonalNote: vi.fn(async (..._a: unknown[]) => ({ error: null as unknown })),
  notes: [] as unknown[],
}));
vi.mock('@/lib/services/personalLayer', () => ({
  addPersonalFile: vi.fn(),
  deletePersonalFile: vi.fn(),
  deletePersonalNote: svc.deletePersonalNote,
  markMyNotesInfoSeen: vi.fn(),
  myNotesInfoSeen: () => true,
  savePersonalNote: svc.savePersonalNote,
  usePersonalLayer: () => ({ notes: svc.notes, files: [] }),
  useShowMyNotes: () => [true, () => {}] as const,
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn(), SONG_FILE_ACCEPT: '*/*', songFileAccept: () => '*/*', prepareSongFile: vi.fn() }));
vi.mock('@/lib/services/songSuggestions', () => ({ openSuggestChange: vi.fn() }));

import { MyNotesBar, openNoteFor, PersonalLayerScope, PersonalLayerSheets } from '../PersonalLayer';
import { UndoDeleteToast } from '@/app/components/ui/UndoDeleteToast';
import { flushDeletes, resetDeferredDeletes } from '@/lib/deferredDelete';
import { handleBackFromStack, useSystemBack } from '@/lib/backStack';

const song = { id: 's1', band_id: 'b1', title: 'Ferry Lights', lyrics: '# Verse\nFerry lights across the water\nStaten Island fading slow' };
const NOTE = { id: 'n1', song_id: 's1', anchor: { type: 'song' as const }, body: 'Breathe before the chorus', created_at: '2026-12-20T10:00:00Z', updated_at: '2026-12-20T10:00:00Z' };

/** The lyrics page under the bar: its own Back closes it (as the reader does). */
const Lyrics: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  useSystemBack(true, () => {
    onBack();
    return true;
  });
  return <p>{song.lyrics}</p>;
};

const page = (onLyricsBack = vi.fn()) => {
  const r = render(
    <>
      <PersonalLayerScope song={song}>
        <Lyrics onBack={onLyricsBack} />
        <MyNotesBar />
      </PersonalLayerScope>
      <PersonalLayerSheets />
      <UndoDeleteToast />
    </>,
  );
  return { ...r, onLyricsBack };
};

beforeEach(() => {
  svc.notes = [NOTE];
  svc.savePersonalNote.mockClear();
  svc.deletePersonalNote.mockClear();
  resetDeferredDeletes();
});
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
});

describe('Deleting my note: it goes, with Undo (case 62)', () => {
  it('Delete note: the note leaves at once, "Note deleted · Undo"; nothing is deleted until the Undo time is up', async () => {
    page();
    expect(screen.getByRole('button', { name: /My note: Breathe before the chorus/ })).toBeTruthy();
    act(() => openNoteFor(song, null, NOTE as never));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete note' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /My note: Breathe/ })).toBeNull());
    const toast = await screen.findByTestId('undo-delete-toast');
    expect(toast).toHaveTextContent('Note deleted');
    expect(svc.deletePersonalNote).not.toHaveBeenCalled();
    fireEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /My note: Breathe before the chorus/ })).toBeTruthy());
    await act(() => flushDeletes());
    expect(svc.deletePersonalNote).not.toHaveBeenCalled();
  });

  it('when the time is up (or the app goes to the background) it is deleted for real', async () => {
    page();
    act(() => openNoteFor(song, null, NOTE as never));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete note' }));
    await act(() => flushDeletes());
    expect(svc.deletePersonalNote).toHaveBeenCalledWith('s1', 'n1');
  });

  it('closing the note with changed text asks before dropping it', async () => {
    page();
    act(() => openNoteFor(song, null, NOTE as never));
    const sheet = await screen.findByRole('dialog', { name: /Ferry Lights/ });
    fireEvent.change(within(sheet).getByRole('textbox'), { target: { value: 'Breathe before the bridge' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    const q = await screen.findByRole('dialog', { name: /Save your changes\?/ });
    expect(screen.getByRole('dialog', { name: /Ferry Lights/ })).toBeTruthy();
    fireEvent.click(within(q).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.savePersonalNote).toHaveBeenCalledWith('s1', { type: 'song' }, 'Breathe before the bridge', 'n1', null));
  });

  it('unchanged text: closes at once', async () => {
    page();
    act(() => openNoteFor(song, null, NOTE as never));
    const sheet = await screen.findByRole('dialog', { name: /Ferry Lights/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Ferry Lights/ })).toBeNull());
    expect(screen.queryByRole('dialog', { name: /Save your changes\?/ })).toBeNull();
  });
});

describe('Back while picking the line cancels only the picking (case 63)', () => {
  it('a pedal pressed meanwhile reaches no screen: the song stays; put down, it is back', () => {
    const step = vi.fn();
    window.addEventListener('keydown', step);
    page();
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    for (const key of ['PageDown', 'ArrowRight']) fireEvent.keyDown(document.body, { key });
    expect(step).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect(step).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', step);
  });

  it('Android or browser Back: the picking ends, the lyrics stay open', () => {
    const { onLyricsBack } = page();
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    expect(screen.getByText('Tap the line for your note')).toBeTruthy();
    act(() => {
      expect(handleBackFromStack()).toBe(true);
    });
    expect(screen.queryByText('Tap the line for your note')).toBeNull();
    expect(onLyricsBack).not.toHaveBeenCalled();
    // The next Back is the lyrics' own again.
    act(() => {
      handleBackFromStack();
    });
    expect(onLyricsBack).toHaveBeenCalledTimes(1);
  });

  it('Esc: the same', () => {
    const { onLyricsBack } = page();
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(screen.queryByText('Tap the line for your note')).toBeNull();
    expect(onLyricsBack).not.toHaveBeenCalled();
  });
});
