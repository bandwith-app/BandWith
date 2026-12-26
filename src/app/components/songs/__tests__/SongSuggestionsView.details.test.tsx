import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

// Song editor (12-15, hub option A): a member's key / tempo / length
// suggestion is shown as values, applied in Song info, and never appended to
// the band notes. Made-up song (New York).
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }), useOptionalBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const m = vi.hoisted(() => ({ review: vi.fn(async () => ({ error: null }) as { error: Error | null }), save: vi.fn(), tell: vi.fn(async () => {}) }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: m.tell, notifySetlistSaved: vi.fn() }));
vi.mock('@/lib/services/songSuggestions', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songSuggestions')>()),
  reviewSongSuggestion: m.review,
}));
vi.mock('@/lib/songEdit', async (orig) => ({ ...(await orig<typeof import('@/lib/songEdit')>()), saveSongEdit: m.save }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getBandGenres: vi.fn(async () => []) }));

import { SuggestionDetail } from '../SongSuggestionsView';
import { encodeDetailsMessage } from '@/lib/songDetailsSuggestion';
import type { SongSuggestion } from '@/lib/songSuggestions';
import type { Song } from '@/lib/services/songs';

const song = { id: 's1', band_id: 'b1', title: 'Queensboro', key: 'Bb', bpm: 92, duration_seconds: 214, notes: 'Capo 2', status: 'ready' } as unknown as Song;
const suggestion = {
  id: 'g1', band_id: 'b1', song_id: 's1', song_title: 'Queensboro', kind: 'note',
  proposed: { note: 'Key: Bb to C\nBPM: 92 to 96' },
  original: { notes: 'Capo 2' }, message: encodeDetailsMessage({ key: 'C', bpm: 96 }, 'Since the spring'), status: 'pending', reason: null, applied: null,
  created_by: 'u2', created_at: '2026-12-10T15:00:00Z', reviewed_by: null, reviewed_at: null, author: { full_name: 'Dana' },
} as unknown as SongSuggestion;

afterEach(() => {
  cleanup();
  m.review.mockClear();
  m.save.mockReset();
  m.tell.mockClear();
});

describe('a key / tempo / length suggestion, for the admin', () => {
  it('shows the values, applies them in Song info and keeps the band notes as they are', async () => {
    m.save.mockResolvedValue({ saved: { ...song, key: 'C', bpm: 96 } });
    const onDone = vi.fn();
    render(<SuggestionDetail s={suggestion} song={song} isAdmin isMine={false} onBack={vi.fn()} onDone={onDone} />);
    const rows = screen.getByRole('list', { name: 'Key, tempo or length' });
    expect(rows.textContent).toContain('B♭');
    expect(rows.textContent).toContain('C');
    expect(rows.textContent).toContain('96');
    expect(screen.getByText('Since the spring')).toBeTruthy();
    // Not a note: no plain Accept that would add it to the band notes, no notes diff.
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(screen.queryByText(/bw:details/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apply in Song info' }));
    const sheet = await screen.findByTestId('song-info-sheet');
    expect((within(sheet).getByRole('textbox', { name: 'BPM' }) as HTMLInputElement).value).toBe('96');
    expect((within(sheet).getByLabelText('Key') as HTMLSelectElement).value).toBe('C');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(m.review).toHaveBeenCalled());
    expect(m.save.mock.calls[0][1]).toMatchObject({ key: 'C', bpm: '96' });
    // Marked handled with nothing to write (migration 267): never the notes as they were when the admin
    // opened it, which would overwrite notes another admin saved since (Codex final audit 12-18, #8).
    expect(m.review).toHaveBeenCalledWith(suggestion, 'accept', expect.objectContaining({ applied: {}, edited: true }));
    expect(JSON.stringify((m.review.mock.calls[0] as unknown[])[2])).not.toContain('Capo 2');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  // One thing, one notice (12-26): the author reads "accepted"; the band hears of the change after it, so 327 knows to leave the author out.
  it.each([
    ['a suggestion applied', suggestion, 'Apply in Song info', null],
    ['a suggested song', { ...suggestion, kind: 'new_song', proposed: {}, original: {}, message: null } as unknown as SongSuggestion, 'Accept with changes', null],
    ['an answer that failed', suggestion, 'Apply in Song info', new Error('no signal')],
  ])('%s: the answer first, then the band is told, once', async (_, s, button, error) => {
    m.save.mockImplementation(async (_song: Song, _patch: unknown, opts?: { tell?: (f: string[]) => void }) => {
      if (opts?.tell) opts.tell(['key', 'tempo']);
      else void (m.tell as (...a: unknown[]) => unknown)('s1', ['key', 'tempo']);
      return { saved: { ...song, key: 'C' } };
    });
    m.review.mockResolvedValueOnce({ error });
    render(<SuggestionDetail s={s} song={song} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: button }));
    const sheet = await screen.findByTestId('song-info-sheet');
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'BPM' }), { target: { value: '97' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(m.tell).toHaveBeenCalledTimes(1));
    expect(m.tell).toHaveBeenCalledWith('s1', ['key', 'tempo']);
    expect(m.review.mock.invocationCallOrder[0]).toBeLessThan(m.tell.mock.invocationCallOrder[0]);
  });

  it('Reject stays', () => {
    render(<SuggestionDetail s={suggestion} song={song} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
  });
});

describe('who suggested it', () => {
  const show = (of: SongSuggestion) => render(<SuggestionDetail s={of} song={song} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);

  it('by name, or “Former member” once their account is deleted', () => {
    show(suggestion);
    expect(screen.getAllByText(/Dana/).length).toBeGreaterThan(0);
    cleanup();
    show({ ...suggestion, created_by: null, author: null } as unknown as SongSuggestion);
    expect(screen.getAllByText(/Former member/).length).toBeGreaterThan(0);
  });
});
