import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/*
 * Codex final audit 12-18, songs:
 *   #9 a chord chart changed by hand (transposed, removed) is saved only over the chart the
 *      sheet opened with, like an analyzed one: another admin's chart saved meanwhile is kept.
 *   #17 Ready → Learning in Song info: the song saved carries the new status, so the page and
 *       the list don't put the old one back over the status just written.
 * Made-up song (New York).
 */
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const edit = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/songEdit', async (orig) => ({ ...(await orig<typeof import('@/lib/songEdit')>()), saveSongEdit: edit.save }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getBandGenres: vi.fn(async () => []) }));

import { SongInfoSheet, SongLyricsSheet } from '../SongSectionSheets';
import type { Song } from '@/lib/services/songs';

const chart = { v: 1, source: 'ireal', title: 'Houston Street', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['G'] }] }] };
const song = { id: 's1', band_id: 'band-1', title: 'Houston Street', artist: 'Nora Whitfield', bpm: 120, time_signature: '4/4', key: 'C', lyrics: 'Down on Houston', chord_chart: chart, status: 'ready' } as unknown as Song;

afterEach(() => {
  cleanup();
  edit.save.mockReset();
});

describe('#9 a chord chart changed by hand is saved only over the one the sheet opened with', () => {
  it('transposed: the save carries the opened chart as its base', async () => {
    edit.save.mockImplementation(async (s: Song, patch: Record<string, unknown>) => ({ saved: { ...s, ...patch } }));
    render(<SongLyricsSheet song={song} open onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Transpose up a semitone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    const [, patch, opts] = edit.save.mock.calls[0];
    expect(patch).toHaveProperty('chordChart');
    expect(opts.chartBase).toEqual(chart);
  });

  it('someone replaced the chart meanwhile: nothing saved, the sheet says so', async () => {
    edit.save.mockResolvedValue({ stale: true });
    const onSaved = vi.fn();
    render(<SongLyricsSheet song={song} open onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Transpose up a semitone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText(/Someone changed this song while you were editing/)).length).toBeGreaterThan(0);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('the chart untouched (lyrics only): no chart base, the lyrics guard as before', async () => {
    edit.save.mockImplementation(async (s: Song) => ({ saved: s }));
    render(<SongLyricsSheet song={{ ...song, chord_chart: null, key: '' } as unknown as Song} open onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: /lyrics/i }), { target: { value: 'Down on Houston Street' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(edit.save.mock.calls[0][2].chartBase).toBeUndefined();
  });
});

describe('#17 Ready → Learning in Song info', () => {
  it('the song handed back carries Learning once the status is written', async () => {
    edit.save.mockImplementation(async (s: Song, patch: Record<string, unknown>) => ({ saved: { ...s, title: patch.title } }));
    const onSaved = vi.fn();
    const onSetStatus = vi.fn(async () => true);
    render(<SongInfoSheet song={song} open onClose={vi.fn()} onSaved={onSaved} onSetStatus={onSetStatus} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Learning' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSetStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }), 'learning');
    expect(onSaved.mock.calls[0][0].status).toBe('learning');
  });

  it('the status write refused (offline, storage full): the song keeps its status', async () => {
    edit.save.mockImplementation(async (s: Song) => ({ saved: s }));
    const onSaved = vi.fn();
    render(<SongInfoSheet song={song} open onClose={vi.fn()} onSaved={onSaved} onSetStatus={vi.fn(async () => false)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Learning' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0][0].status).toBe('ready');
  });
});
