/**
 * Song editor redesign (12-15): the picker's "New song" is the quick add
 * sheet — the duplicate check, the built-in list and the band notice that
 * the picker used to skip — and the new song is added to the set.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

const band = vi.hoisted(() => ({ id: 'band-1' }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: band.id, name: 'Hudson Line' }, isAdmin: true }),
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
import { scrambleMusic } from '@/lib/ireal';

const PLAIN = '{*AT44C^7 A-7 |D-7 G7 |N1E-7 A7 }|N2D-7 G7 |C6 |x Z';
const songField = (title: string) => [title, 'Doe Jane', '', 'Ballad', 'G', '', scrambleMusic(PLAIN), 'Jazz-Ballad', '72', '1'].join('=');
const LIST = `irealb://${encodeURIComponent([songField('Harbor Lights'), songField('Harbor Lights (live)'), 'Hudson Book'].join('==='))}`;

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

  it('started from the search, the new song takes a PDF too (Dec 25: only Repertoire offered it)', async () => {
    const onSelect = vi.fn();
    render(<SongPicker isOpen onClose={() => {}} onSelect={onSelect} />);
    await screen.findByText('Empire State of Mind');
    fireEvent.change(screen.getByPlaceholderText('Title or artist'), { target: { value: 'Brooklyn Nights' } });
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    const sheet = await screen.findByTestId('add-song-sheet');
    const input = sheet.querySelector<HTMLInputElement>('[data-quick-add-file]')!;
    const opened = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Add a file/ }));
    expect(opened).toHaveBeenCalledTimes(1);
    const pdf = new File(['%PDF-1.4'], 'brooklyn-nights.pdf', { type: 'application/pdf' });
    pdf.arrayBuffer = async () => new TextEncoder().encode('%PDF-1.4').buffer as ArrayBuffer;
    fireEvent.change(input, { target: { files: [pdf] } });
    expect(await screen.findByText('brooklyn-nights.pdf')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(onSelect).toHaveBeenCalled());
    const sent = qa.quickAddSong.mock.lastCall![0] as { chart?: File; title: string };
    expect(sent.title).toBe('Brooklyn Nights');
    expect(sent.chart?.name).toBe('brooklyn-nights.pdf');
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

  it('a gig’s picker: an import that stops half way, then another way to start: the song added is picked', async () => {
    const onSelect = vi.fn();
    qa.quickAddSong.mockImplementation(async (input: Record<string, unknown>) =>
      input.title === 'Harbor Lights'
        ? { song: { id: 'new-2', band_id: 'band-1', title: 'Harbor Lights', artist: 'Jane Doe', status: 'learning' } }
        : ({ error: new Error('refused') } as never),
    );
    render(<SongPicker isOpen onClose={() => {}} onSelect={onSelect} />);
    await screen.findByText('Empire State of Mind');
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    fireEvent.click(await screen.findByRole('button', { name: /^From iReal Pro/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search the forum' }), { target: { value: 'Harbor Lights' } });
    fireEvent.paste(screen.getByLabelText('iReal Pro link'), { clipboardData: { getData: () => LIST } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 songs' }));
    await screen.findByRole('button', { name: 'Try again' });
    fireEvent.click(screen.getByRole('button', { name: 'Other ways to start' }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-2', title: 'Harbor Lights' }));
  });
  it('the band is changed after an import stopped: its song isn’t picked for the new band’s gig', async () => {
    const onSelect = vi.fn();
    qa.quickAddSong.mockImplementation(async (input: Record<string, unknown>) =>
      input.title === 'Harbor Lights'
        ? { song: { id: 'new-2', band_id: 'band-1', title: 'Harbor Lights', artist: 'Jane Doe', status: 'learning' } }
        : ({ error: new Error('refused') } as never),
    );
    const { rerender } = render(<SongPicker isOpen onClose={() => {}} onSelect={onSelect} />);
    await screen.findByText('Empire State of Mind');
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    fireEvent.click(await screen.findByRole('button', { name: /^From iReal Pro/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search the forum' }), { target: { value: 'Harbor Lights' } });
    fireEvent.paste(screen.getByLabelText('iReal Pro link'), { clipboardData: { getData: () => LIST } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 songs' }));
    await screen.findByRole('button', { name: 'Try again' });
    band.id = 'band-2';
    try {
      rerender(<SongPicker isOpen onClose={() => {}} onSelect={onSelect} zIndex={111} />);
      fireEvent.click(screen.getByRole('button', { name: 'Other ways to start' }));
      expect(onSelect).not.toHaveBeenCalled();
    } finally {
      band.id = 'band-1';
    }
  });
});
