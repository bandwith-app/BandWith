import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
const save = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ error: null, queued: false })));
vi.mock('@/lib/services/personalLayer', () => ({
  addPersonalFile: vi.fn(), deletePersonalFile: vi.fn(), deletePersonalNote: vi.fn(), savePersonalNote: (...a: unknown[]) => save(...a), markMyNotesInfoSeen: vi.fn(), myNotesInfoSeen: () => true,
  usePersonalLayer: () => ({ notes: [{ id: 'n1', song_id: 's1', anchor: { type: 'chord', line: 'Paper boats on the water', occ: 0, chord: 'F' }, body: 'let it ring' }], files: [] }),
  useShowMyNotes: () => [true, vi.fn()] as const,
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn(), SONG_FILE_ACCEPT: '*/*', songFileAccept: () => '*/*', prepareSongFile: vi.fn() }));
vi.mock('@/lib/services/songSuggestions', () => ({ openSuggestChange: vi.fn() }));

import { PersonalLayerScope, PersonalLayerSheets } from '../PersonalLayer';
import { LyricsText } from '@/app/components/ui/LyricsViewer';
import { TransposeProvider } from '@/app/components/ui/Transpose';

afterEach(cleanup);
const song = { id: 's1', band_id: 'b1', title: 'Paper Boats', lyrics: '[C]Paper boats on the [F]water' };
const show = (semitones: number) =>
  render(
    <>
      <TransposeProvider semitones={semitones} songKey="C">
        <PersonalLayerScope song={song}>
          <LyricsText lyrics={song.lyrics} size={24} />
        </PersonalLayerScope>
      </TransposeProvider>
      {/* In the app's root, as AuthenticatedApp draws it: outside the song's key. */}
      <PersonalLayerSheets />
    </>,
  );

describe('my note on a chord', () => {
  it('names the chord as it is read on this page, not the one written', () => {
    show(2);
    expect(screen.getByRole('button', { name: 'My note: let it ring' }).textContent).toBe('Glet it ring');
    cleanup();
    show(0);
    expect(screen.getByRole('button', { name: 'My note: let it ring' }).textContent).toBe('Flet it ring');
  });

  it('its sheet offers the chords as they are read here, and keeps the written one', async () => {
    show(2);
    fireEvent.click(screen.getByRole('button', { name: 'My note: let it ring' }));
    const on = within(screen.getByRole('group', { name: 'Note on' }));
    expect(on.getAllByRole('button').map((b) => b.textContent)).toEqual(expect.arrayContaining(['D', 'G']));
    expect(on.queryByRole('button', { name: 'C' })).toBeNull();
    fireEvent.click(on.getByRole('button', { name: 'D' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(save.mock.calls[0][1]).toMatchObject({ type: 'chord', chord: 'C' });
  });
});
