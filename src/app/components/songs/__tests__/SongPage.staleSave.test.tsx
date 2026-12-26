import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/*
 * Codex re-audit 12-18, item 8: a Song info save that also writes a new status keeps the sheet busy
 * until the status is written, and its late completion never closes an editor opened since (Band
 * notes with unsaved text, or the same sheet opened again). Made-up song (New York).
 */
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
}));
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
vi.mock('@/lib/liveV2', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/liveV2')>()),
  useLiveV2: () => false,
}));
vi.mock('@/lib/services/lineTimings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/lineTimings')>()),
  loadLineSync: vi.fn(async () => ({ source: null })),
}));
const edit = vi.hoisted(() => ({ save: vi.fn(), draft: vi.fn() }));
vi.mock('@/lib/songEdit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/songEdit')>()),
  saveSongEdit: edit.save,
}));
vi.mock('@/lib/songDraftSave', () => ({ saveSongDraft: edit.draft }));

import { SongPage, type SongPageProps } from '../SongPage';
import { SongInfoSheet } from '../SongSectionSheets';
import type { Song } from '@/lib/services/songs';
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
  duration_seconds: 214,
  status: 'ready',
  priority: 'normal',
  lyrics: 'Lights on the bridge',
  notes: 'Watch the ending',
} as unknown as Song;

/** A status write that answers only when the test says so (a slow connection). */
const slowStatus = () => {
  let answer: (ok: boolean) => void = () => {};
  const fn = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
  return { fn, answer: (ok: boolean) => answer(ok) };
};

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

/** Song info: Ready → Learning, Save; waits until the song itself is saved and the status write is out. */
const saveLearning = async (status: ReturnType<typeof slowStatus>) => {
  const sheet = await screen.findByTestId('song-info-sheet');
  fireEvent.click(await within(sheet).findByRole('button', { name: 'Learning' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(status.fn).toHaveBeenCalled());
  return sheet;
};

afterEach(() => {
  cleanup();
  edit.save.mockReset();
  edit.draft.mockReset();
});

describe('re-audit #8: a slow status write after a Song info save', () => {
  it('the sheet stays busy (Save disabled, no close) until the status is written', async () => {
    edit.save.mockImplementation(async (s: Song, patch: Record<string, unknown>) => ({ saved: { ...s, title: patch.title } }));
    const status = slowStatus();
    const onClose = vi.fn();
    render(<SongInfoSheet song={song} open onClose={onClose} onSaved={vi.fn()} onSetStatus={status.fn} />);
    const sheet = await saveLearning(status);
    await act(async () => {});
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => status.answer(true));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('the fields are locked while saving: nothing typed then is dropped by the close (audit c, #8)', async () => {
    edit.save.mockImplementation(async (s: Song, patch: Record<string, unknown>) => ({ saved: { ...s, title: patch.title } }));
    const status = slowStatus();
    render(<SongInfoSheet song={song} open onClose={vi.fn()} onSaved={vi.fn()} onSetStatus={status.fn} />);
    const sheet = await saveLearning(status);
    await act(async () => {});
    const fields = [...sheet.querySelectorAll('input, textarea, select, button')].filter((el) => !el.closest('[aria-hidden="true"]'));
    expect(fields.length).toBeGreaterThan(4);
    const open = fields.filter((el) => !el.matches(':disabled')).map((el) => el.getAttribute('aria-label') || el.textContent || el.tagName);
    expect(open).toEqual([]);
    expect(within(sheet).getByRole('textbox', { name: /Song title/ }).matches(':disabled')).toBe(true);
    await act(async () => status.answer(true));
    await waitFor(() => expect(within(sheet).getByRole('textbox', { name: /Song title/ }).matches(':disabled')).toBe(false));
  });

  // Block 3 (Dec 20): the page's editor replaced its sheets. Its one Save waits for the status the same way.
  it('the song page’s editor: locked and open until the status is written, then back on the song', { timeout: 30000 }, async () => {
    edit.draft.mockImplementation(async (s: Song) => ({ saved: s }));
    const status = slowStatus();
    const onSaved = vi.fn();
    render(<SongPage {...props({ onSetStatus: status.fn, onSaved })} />);
    fireEvent.click(within(screen.getByTestId('song-page')).getByRole('button', { name: 'Editor' }));
    const editor = await screen.findByTestId('song-editor');
    fireEvent.click(within(screen.getByRole('group', { name: 'Editor mode' })).getByRole('button', { name: 'Expert' }));
    fireEvent.click(within(editor).getByRole('button', { name: 'Learning' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(status.fn).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.getByTestId('song-editor')).toBeTruthy();
    expect(within(editor).getByLabelText('Band notes').matches(':disabled')).toBe(true);
    await act(async () => status.answer(true));
    await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull());
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ status: 'learning' }));
  });

  it('the same sheet closed and opened again meanwhile: the old save does not close the new opening', async () => {
    edit.save.mockImplementation(async (s: Song, patch: Record<string, unknown>) => ({ saved: { ...s, title: patch.title } }));
    const status = slowStatus();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const { rerender } = render(<SongInfoSheet song={song} open onClose={onClose} onSaved={onSaved} onSetStatus={status.fn} />);
    await saveLearning(status);
    // The page closed the sheet (another song, then back) and opened it again.
    rerender(<SongInfoSheet song={song} open={false} onClose={onClose} onSaved={onSaved} onSetStatus={status.fn} />);
    rerender(<SongInfoSheet song={song} open onClose={onClose} onSaved={onSaved} onSetStatus={status.fn} />);
    await act(async () => status.answer(true));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    await act(async () => {});
    expect(onClose).not.toHaveBeenCalled();
  });
});
