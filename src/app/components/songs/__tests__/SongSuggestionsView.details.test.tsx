import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within, act } from '@testing-library/react';

// Song editor (12-15, hub option A): a member's key / tempo / length
// suggestion is shown as values, applied in Song info, and never appended to
// the band notes. Made-up song (New York).
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }), useOptionalBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const m = vi.hoisted(() => ({ review: vi.fn(async () => ({ error: null }) as { error: Error | null }), save: vi.fn(), tell: vi.fn(async () => {}), now: vi.fn(async (): Promise<unknown> => null), stored: vi.fn(async (): Promise<unknown> => ({ data: null, error: null })) }));
vi.mock('@/lib/services/songDetailsAccept', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songDetailsAccept')>()), readDetailsNow: m.now }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: m.tell, notifySetlistSaved: vi.fn() }));
vi.mock('@/lib/services/songSuggestions', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songSuggestions')>()),
  reviewSongSuggestion: m.review,
  getSongSuggestion: m.stored,
}));
vi.mock('@/lib/songEdit', async (orig) => ({ ...(await orig<typeof import('@/lib/songEdit')>()), saveSongEdit: m.save }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getBandGenres: vi.fn(async () => []) }));

import { SuggestionDetail } from '../SongSuggestionsView';
import { encodeDetailsMessage } from '@/lib/songDetailsSuggestion';
import { audioKey } from '@/lib/tempoMap';
import type { SongSuggestion } from '@/lib/songSuggestions';
import type { Song } from '@/lib/services/songs';

const song = { id: 's1', band_id: 'b1', title: 'Queensboro', key: 'Bb', bpm: 92, duration_seconds: 214, notes: 'Capo 2', status: 'ready' } as unknown as Song;
const suggestion = {
  id: 'g1', band_id: 'b1', song_id: 's1', song_title: 'Queensboro', kind: 'note',
  proposed: { note: 'Key: Bb to C\nBPM: 92 to 96' },
  original: { notes: 'Capo 2' }, message: encodeDetailsMessage({ key: 'C', bpm: 96 }, 'Since the spring'), status: 'pending', reason: null, applied: null,
  created_by: 'u2', created_at: '2026-12-10T15:00:00Z', reviewed_by: null, reviewed_at: null, author: { full_name: 'Dana' },
} as unknown as SongSuggestion;

// A recording, and a tempo map made on it: a new tempo is looked at in Song info.
const AUDIO = 'sb://song-files/b1/queensboro.mp3';
const recorded = { ...song, audio_url: AUDIO } as unknown as Song;
const map = { v: 1, audio: audioKey(AUDIO), source: 'tap', segments: [{ at: 0, bpm: 92 }] };

beforeEach(() => {
  m.now.mockReset().mockResolvedValue({ ...recorded, tempo_map: map });
  m.stored.mockReset().mockResolvedValue({ data: suggestion, error: null });
});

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
    render(<SuggestionDetail s={suggestion} song={recorded} isAdmin isMine={false} onBack={vi.fn()} onDone={onDone} />);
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
    render(<SuggestionDetail s={s} song={recorded} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: button }));
    const sheet = await screen.findByTestId('song-info-sheet');
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'BPM' }), { target: { value: '97' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(m.tell).toHaveBeenCalledTimes(1));
    expect(m.tell).toHaveBeenCalledWith('s1', ['key', 'tempo']);
    expect(m.review.mock.invocationCallOrder[0]).toBeLessThan(m.tell.mock.invocationCallOrder[0]);
  });

  it('Reject stays', () => {
    render(<SuggestionDetail s={suggestion} song={recorded} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
  });
});

describe('Accept, in one tap', () => {
  const only = (values: Parameters<typeof encodeDetailsMessage>[0]) => ({ ...suggestion, message: encodeDetailsMessage(values) }) as unknown as SongSuggestion;
  const show = (s: SongSuggestion, of: Song, onDone = vi.fn()) => {
    render(<SuggestionDetail s={s} song={of} isAdmin isMine={false} onBack={vi.fn()} onDone={onDone} />);
    return onDone;
  };
  const accept = () => fireEvent.click(screen.getByRole('button', { name: 'Accept' }));

  it('no recording: the values are written, the suggestion closed as accepted, the band told once', async () => {
    m.now.mockResolvedValue({ ...song });
    m.save.mockImplementation(async (_s: Song, _p: unknown, opts: { tell: (f: string[]) => void }) => {
      opts.tell(['key', 'tempo']);
      return { saved: { ...song, key: 'C', bpm: 96 } };
    });
    const onDone = show(suggestion, song);
    expect(screen.queryByRole('button', { name: 'Apply in Song info' })).toBeNull();
    accept();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(m.save.mock.calls[0][1]).toEqual({ key: 'C', bpm: '96' });
    expect(m.review).toHaveBeenCalledWith(suggestion, 'accept', expect.objectContaining({ applied: {}, edited: false }));
    expect(m.tell).toHaveBeenCalledTimes(1);
  });

  it('a key or a length moves no click: with a recording too', async () => {
    m.save.mockResolvedValue({ saved: song });
    show(only({ key: 'C', duration_seconds: 200 }), recorded);
    accept();
    await waitFor(() => expect(m.review).toHaveBeenCalled());
    expect(m.save.mock.calls[0][1]).toEqual({ key: 'C', durationSeconds: 200 });
  });

  it.each([
    ['a tempo map', map, 'This song has a tempo map: check the new tempo in Song info.'],
    ['a recording', null, 'This song has a recording: check the new tempo in Song info.'],
  ])('a new tempo with %s: in Song info, and it says why', async (_, tempo_map, why) => {
    m.now.mockResolvedValue({ ...recorded, tempo_map });
    show(only({ bpm: 96 }), recorded);
    expect(await screen.findByText(why)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Apply in Song info' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it('a recording added since the page opened: nothing is written, and it says why', async () => {
    m.now.mockResolvedValueOnce({ ...song }).mockResolvedValue({ ...recorded, tempo_map: null });
    show(only({ bpm: 96 }), song);
    await act(async () => {});
    accept();
    expect(await screen.findByText('This song has a recording: check the new tempo in Song info.')).toBeTruthy();
    expect(m.save).not.toHaveBeenCalled();
    expect(m.review).not.toHaveBeenCalled();
  });

  it('another admin changed the key since: shown first, written at the next tap', async () => {
    m.now.mockResolvedValue({ ...song, key: 'A' });
    m.save.mockResolvedValue({ saved: song });
    show(only({ key: 'C' }), song);
    accept();
    expect(await screen.findByText('The song changed while you were looking. Check it again.')).toBeTruthy();
    expect(m.save).not.toHaveBeenCalled();
    expect(screen.getByRole('list', { name: 'Key, tempo or length' }).textContent).toContain('A');
    accept();
    await waitFor(() => expect(m.review).toHaveBeenCalled());
  });

  it('another admin answered it since: the song is left alone', async () => {
    m.stored.mockResolvedValue({ data: { ...suggestion, status: 'rejected' }, error: null });
    m.review.mockResolvedValueOnce({ error: new Error('This suggestion was already reviewed') });
    show(only({ key: 'C' }), song);
    accept();
    await waitFor(() => expect(m.review).toHaveBeenCalled());
    expect(m.save).not.toHaveBeenCalled();
  });

  it('no signal: nothing is written, it says so, and Accept is still there', async () => {
    m.now.mockRejectedValue(new Error('Failed to fetch'));
    show(only({ key: 'C' }), song);
    accept();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(m.review).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(false);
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
