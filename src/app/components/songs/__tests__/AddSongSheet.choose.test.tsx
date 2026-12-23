/**
 * Dec 20 feedback, case 43: Add song was one form with everything at once
 * (title, artist, key, BPM, duration, recording, status). Now I first choose
 * how to start; the rest is in "More options". Case 44: from iReal Pro,
 * several songs of a playlist come in together.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: null }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));
const qa = vi.hoisted(() => ({
  quickAddSong: vi.fn(async (input: Record<string, unknown>) => ({ song: { id: `new-${String(input?.title)}`, band_id: 'b1', title: input?.title } })),
}));
vi.mock('@/lib/services/quickAddSong', async (orig) => ({ ...(await orig<object>()), quickAddSong: qa.quickAddSong }));
vi.mock('@/lib/services/songFiles', () => ({
  prepareSongFile: async (f: File) => ({ file: f, error: null }),
  classifySongFile: (f: File) => (f.type.startsWith('audio/') ? 'audio' : 'chart'),
  songFileAccept: () => '*/*',
  safeHttpsUrl: (u: string) => u,
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { AddSongSheet } from '../QuickAddSong';
import { scrambleMusic } from '@/lib/ireal';

beforeEach(() => qa.quickAddSong.mockClear());
afterEach(() => {
  cleanup();
  // What was typed and not added is kept on the device: each test starts without it.
  localStorage.clear();
});

const PLAIN = '{*AT44C^7 A-7 |D-7 G7 |N1E-7 A7 }|N2D-7 G7 |C6 |x Z';
const songField = (title: string, key: string, bpm: string) => [title, 'Doe Jane', '', 'Ballad', key, '', scrambleMusic(PLAIN), 'Jazz-Ballad', bpm, '1'].join('=');
const LIST = `irealb://${encodeURIComponent([songField('Harbor Lights', 'G', '72'), songField('Harbor Lights (live)', 'A', '88'), songField('Autumn in Queens', 'F', '120'), 'Hudson Book'].join('==='))}`;

describe('Add song: first choose how to start (43)', () => {
  it('shows three ways to start and More options, not the whole form', () => {
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={() => {}} />);
    expect(screen.getByRole('button', { name: /^Write it/ }).textContent).toContain('Title, artist, lyrics');
    expect(screen.getByRole('button', { name: /^From iReal Pro/ }).textContent).toContain('Chords, key and tempo');
    expect(screen.getByRole('button', { name: /^From a file/ }).textContent).toContain('Recording, PDF, lyrics');
    expect(screen.getByRole('button', { name: 'More options' })).toBeTruthy();
    expect(screen.queryByLabelText(/song title/i)).toBeNull();
    expect(screen.queryByLabelText('Key')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Learning' })).toBeNull();
  });

  it('Write it: title, artist and lyrics; key, tempo and status wait in More options', async () => {
    const onSaved = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }));
    fireEvent.change(screen.getByLabelText(/song title/i), { target: { value: 'Hudson River Blues' } });
    fireEvent.change(screen.getByLabelText('Original artist'), { target: { value: 'The Ferry Lights' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Lyrics' }), { target: { value: 'Down by the river\nwhere the ferries sing' } });
    expect(screen.queryByLabelText('Key')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByLabelText('Key')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Learning' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(qa.quickAddSong).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Hudson River Blues', artist: 'The Ferry Lights', lyrics: 'Down by the river\nwhere the ferries sing', status: 'learning' }),
    );
  });

  it('More options from the start opens the whole form', () => {
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByLabelText(/song title/i)).toBeTruthy();
    expect(screen.getByLabelText('Key')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Learning' })).toBeTruthy();
  });

  it('From a file: the file picked names the song and is attached', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={() => {}} />);
    const input = document.querySelector('[data-quick-add-file]') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: /^From a file/ }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [new File(['x'], 'brooklyn_nights-demo.mp3', { type: 'audio/mpeg' })] } });
    await waitFor(() => expect((screen.getByLabelText(/song title/i) as HTMLInputElement).value).toBe('brooklyn nights demo'));
    expect(screen.getByText('brooklyn_nights-demo.mp3')).toBeTruthy();
  });

  it('From iReal Pro: the playlist’s ticked songs are added together, with their key and tempo (44)', async () => {
    const onSaved = vi.fn();
    const onSavedMany = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={onSaved} onSavedMany={onSavedMany} />);
    fireEvent.click(screen.getByRole('button', { name: /^From iReal Pro/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search the forum' }), { target: { value: 'Harbor Lights' } });
    fireEvent.paste(screen.getByLabelText('iReal Pro link'), { clipboardData: { getData: () => LIST } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 songs' }));
    await waitFor(() => expect(onSavedMany).toHaveBeenCalled());
    expect(qa.quickAddSong).toHaveBeenCalledTimes(2);
    expect(qa.quickAddSong.mock.calls.map((c) => (c[0] as { title: string }).title)).toEqual(['Harbor Lights', 'Harbor Lights (live)']);
    expect(qa.quickAddSong.mock.calls[1][0]).toMatchObject({ key: 'A', bpm: '88', chordChart: expect.objectContaining({ title: 'Harbor Lights (live)' }) });
    expect(onSavedMany.mock.calls[0][0]).toHaveLength(2);
    expect(onSaved).not.toHaveBeenCalled();
    // Checked on their page before they're played, as the list import does.
    expect(qa.quickAddSong.mock.calls.every((c) => (c[0] as { status: string }).status === 'learning')).toBe(true);
  });

  it('From iReal Pro: an import that stops half way keeps what it added; Try again goes on from there', async () => {
    const onSavedMany = vi.fn();
    const onClose = vi.fn();
    qa.quickAddSong.mockImplementationOnce(async (input: Record<string, unknown>) => ({ song: { id: 'new-1', band_id: 'b1', title: input?.title } }));
    qa.quickAddSong.mockImplementationOnce(async () => ({ error: new Error('Failed to fetch') }) as never);
    const view = render(<AddSongSheet open onClose={onClose} bandId="b1" isAdmin onSaved={vi.fn()} onSavedMany={onSavedMany} />);
    fireEvent.click(screen.getByRole('button', { name: /^From iReal Pro/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search the forum' }), { target: { value: 'Harbor Lights' } });
    fireEvent.paste(screen.getByLabelText('iReal Pro link'), { clipboardData: { getData: () => LIST } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 songs' }));
    await screen.findByRole('alert');
    expect(onSavedMany).not.toHaveBeenCalled();
    // Try again: only the second is sent, the first is there already.
    qa.quickAddSong.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onSavedMany).toHaveBeenCalled());
    expect(qa.quickAddSong.mock.calls.map((c) => (c[0] as { title: string }).title)).toEqual(['Harbor Lights (live)']);
    expect(onSavedMany.mock.calls[0][0].map((x: { title: string }) => x.title)).toEqual(['Harbor Lights', 'Harbor Lights (live)']);
    expect(onSavedMany.mock.calls[0][1]).toEqual({ alreadyThere: 0, kept: [], late: false });
    view.unmount();
  });

  it('From iReal Pro: closing after an import stopped half way hands the added songs to the list', async () => {
    const onSavedMany = vi.fn();
    qa.quickAddSong.mockImplementationOnce(async (input: Record<string, unknown>) => ({ song: { id: 'new-1', band_id: 'b1', title: input?.title } }));
    qa.quickAddSong.mockImplementationOnce(async () => ({ error: new Error('Failed to fetch') }) as never);
    render(<AddSongSheet open onClose={vi.fn()} bandId="b1" isAdmin onSaved={vi.fn()} onSavedMany={onSavedMany} />);
    fireEvent.click(screen.getByRole('button', { name: /^From iReal Pro/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search the forum' }), { target: { value: 'Harbor Lights' } });
    fireEvent.paste(screen.getByLabelText('iReal Pro link'), { clipboardData: { getData: () => LIST } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 songs' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(onSavedMany).toHaveBeenCalledWith([expect.objectContaining({ title: 'Harbor Lights' })], { alreadyThere: 0, kept: [], late: false });
  });

  it('members still suggest with title, artist and a link (no choice to make)', () => {
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin={false} onSaved={() => {}} />);
    expect(screen.queryByRole('button', { name: /^Write it/ })).toBeNull();
    expect(screen.getByLabelText(/song title/i)).toBeTruthy();
  });
});
