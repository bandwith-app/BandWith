/**
 * Song editor redesign (12-15): the picker's "New song" is the quick add
 * sheet — the duplicate check, the built-in list and the band notice that
 * the picker used to skip — and the new song is added to the set.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: null }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [{ id: 'song-1', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', status: 'ready' }], error: null })),
}));
const qa = vi.hoisted(() => ({
  quickAddSong: vi.fn(async (input: Record<string, unknown>) =>
    input.allowDuplicate || input.title !== 'Empire State of Mind'
      ? { song: { id: 'new-1', band_id: 'band-1', title: input.title, artist: input.artist, status: 'ready' } }
      : { duplicateOf: 'Empire State of Mind' },
  ),
}));
vi.mock('@/lib/services/quickAddSong', () => ({ quickAddSong: qa.quickAddSong, titleFromFileName: (n: string) => n }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SongPicker } from '../SongPicker';

beforeEach(() => {
  qa.quickAddSong.mockClear();
});
afterEach(cleanup);

describe('SongPicker: New song', () => {
  it('opens the quick add sheet with the search as the title, and adds the new song to the set', async () => {
    const onSelect = vi.fn();
    render(<SongPicker isOpen onClose={() => {}} onSelect={onSelect} />);
    await screen.findByText('Empire State of Mind');
    fireEvent.change(screen.getByPlaceholderText('Title or artist'), { target: { value: 'Brooklyn Nights' } });
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    const sheet = await screen.findByTestId('add-song-sheet');
    expect((screen.getByLabelText(/song title/i) as HTMLInputElement).value).toBe('Brooklyn Nights');
    expect(sheet).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-1', title: 'Brooklyn Nights' })));
    expect(qa.quickAddSong).toHaveBeenCalledWith(expect.objectContaining({ bandId: 'band-1', isAdmin: true, title: 'Brooklyn Nights' }));
  });

  it('a song already in the library is said once, like the repertoire', async () => {
    const onSelect = vi.fn();
    render(<SongPicker isOpen onClose={() => {}} onSelect={onSelect} />);
    await screen.findByText('Empire State of Mind');
    fireEvent.change(screen.getByPlaceholderText('Title or artist'), { target: { value: 'Empire State of Mind' } });
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    await screen.findByTestId('add-song-sheet');
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    expect(await screen.findByText(/already in your library/)).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
