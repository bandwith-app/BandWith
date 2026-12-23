import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/*
 * Codex final audit 12-18, songs:
 *   #9 a chord chart changed by hand (transposed, removed) is saved only over the song the
 *      editor opened (block 3: the editor replaced the sheet): another admin's chart is kept.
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
const draftSave = vi.hoisted(() => vi.fn());
vi.mock('@/lib/songDraftSave', () => ({ saveSongDraft: draftSave }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getBandGenres: vi.fn(async () => []) }));

import { SongInfoSheet } from '../SongSectionSheets';
import { SongEditor } from '../SongEditor';
import type { SongDraft } from '@/lib/songDraft';
import type { Song } from '@/lib/services/songs';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

// Signed in, as the app says it to the offline queue (a song's save looks there first).
beforeEach(() => setOfflineQueueUser('me'));

const chart = { v: 1, source: 'ireal', title: 'Houston Street', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['G'] }] }] };
const song = { id: 's1', band_id: 'band-1', title: 'Houston Street', artist: 'Nora Whitfield', bpm: 120, time_signature: '4/4', key: 'C', lyrics: 'Down on Houston', chord_chart: chart, status: 'ready' } as unknown as Song;

afterEach(() => {
  cleanup();
  edit.save.mockReset();
  draftSave.mockReset();
});

// Block 3 (Dec 20): the Lyrics & chords sheet became the song editor; its one Save is guarded on
// the whole song as opened (updated_at), so a chart changed by hand is kept as before.
describe('#9 a chord chart changed by hand is saved only over the song the editor opened', () => {
  const openChords = (s: Song = song, onSaved = vi.fn()) =>
    render(<SongEditor song={s} pane={false} step="chords" onDone={vi.fn()} onSaved={onSaved} onSetStatus={vi.fn()} liveV2={false} />);

  it('transposed: the save carries the song as opened as its base', async () => {
    draftSave.mockImplementation(async (s: Song) => ({ saved: s }));
    openChords();
    fireEvent.click(screen.getByRole('button', { name: 'Transpose up a semitone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(draftSave).toHaveBeenCalled());
    const [base, draft] = draftSave.mock.calls[0] as [Song, SongDraft];
    expect(base.chord_chart).toEqual(chart);
    expect(draft.chart).not.toEqual(chart);
    expect(draft.key).not.toBe('C');
  });

  it('someone replaced the chart meanwhile: nothing saved, the editor asks which to keep', async () => {
    draftSave.mockImplementation(async (_b: Song, d: SongDraft) => ({
      conflict: { theirs: { ...song, updated_at: 't2' }, draft: d, by: null, conflicts: [{ field: 'chart', mine: d.chart, theirs: chart }] },
    }));
    const onSaved = vi.fn();
    openChords(song, onSaved);
    fireEvent.click(screen.getByRole('button', { name: 'Transpose up a semitone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('dialog', { name: 'Someone changed this song' })).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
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
