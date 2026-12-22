import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent, within } from '@testing-library/react';

// Dec 20 feedback 60 and 304: "couldn't load" is not "gone" nor "nothing".
// 60: the songs read fails: the suggestion says it couldn't load the song,
// with Try again, never "no longer in the repertoire". 304: the suggestions
// read fails: only the error with Try again, no "Nothing to review", no
// zero counts. Made-up New York songs.
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ rows: [] as Row[], songs: [] as Row[], failSongs: 0, failList: 0 }));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let ids: unknown[] = [];
    const b: Record<string, unknown> = {
      select: () => b,
      in: (_k: string, v: unknown[]) => ((ids = v), b),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
        if (table === 'songs' && db.failSongs > 0) {
          db.failSongs--;
          return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(res, rej);
        }
        return Promise.resolve({ data: db.songs.filter((s) => ids.includes(s.id)), error: null }).then(res, rej);
      },
    };
    return b;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { from, channel: () => channel, removeChannel: vi.fn() }, isDemoMode: false };
});
vi.mock('@/lib/services/songSuggestions', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songSuggestions')>()),
  listSongSuggestions: async (_b: string, o: { status?: string | string[] }) => {
    if (db.failList > 0) {
      db.failList--;
      return { data: null, error: { message: 'TypeError: Failed to fetch' } };
    }
    const want = Array.isArray(o.status) ? o.status : [o.status];
    return { data: db.rows.filter((r) => want.includes(r.status as string)), error: null };
  },
  countSongSuggestions: async (_b: string, o: { status: string | string[] }) => {
    if (db.failList > 0) return null;
    const want = Array.isArray(o.status) ? o.status : [o.status];
    return db.rows.filter((r) => want.includes(r.status as string)).length;
  },
  getSongSuggestion: async () => ({ data: null, error: null }),
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin-1' } }), useOptionalAuth: () => ({ user: { id: 'admin-1' } }) }));

import { SongSuggestionsView } from '../SongSuggestionsView';
import { closeSongSuggestions, openSongSuggestions } from '@/lib/services/songSuggestions';

const suggestion = (id: string, kind: string, songId: string, title: string): Row => ({
  id, band_id: 'b1', song_id: songId, song_title: title, kind,
  proposed: kind === 'lyrics' ? { lyrics: 'Under the Queensboro lights' } : kind === 'note' ? { note: 'Count in 4' } : {},
  original: kind === 'lyrics' ? { lyrics: 'Under the Brooklyn lights' } : {}, message: null, status: 'pending', reason: null, applied: null,
  created_by: 'member-1', created_at: '2026-12-10T15:00:00Z', reviewed_by: null, reviewed_at: null,
  author: { id: 'member-1', full_name: 'Jordan Lee' }, reviewer: null,
});
const song = (id: string, title: string): Row => ({ id, band_id: 'b1', title, artist: 'The Hudson Line', status: 'suggested', lyrics: 'Under the Brooklyn lights', notes: '' });

afterEach(() => {
  act(() => closeSongSuggestions());
  cleanup();
  db.failSongs = 0;
  db.failList = 0;
});

describe('suggestions: couldn’t load is not gone (60) nor nothing (304)', () => {
  it('a new song whose read failed: "Couldn’t load the song" with Try again, then the song (60)', async () => {
    db.rows = [suggestion('g1', 'new_song', 's1', 'Ferry Lights')];
    db.songs = [song('s1', 'Ferry Lights')];
    db.failSongs = 1;
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions({ suggestionId: 'g1' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load the song');
    expect(screen.queryByText('This song is no longer in the repertoire.')).toBeNull();
    await act(async () => fireEvent.click(within(alert).getByRole('button', { name: 'Try again' })));
    expect(await screen.findByText('The Hudson Line')).toBeTruthy();
    expect(screen.queryByText('Couldn’t load the song')).toBeNull();
    expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a lyrics correction whose song read failed says so too, with Try again (60)', async () => {
    db.rows = [suggestion('g2', 'lyrics', 's2', 'Queensboro')];
    db.songs = [song('s2', 'Queensboro')];
    db.failSongs = 1;
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions({ suggestionId: 'g2' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load the song');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('a song really gone (the read worked) says it is no longer in the repertoire (60)', async () => {
    db.rows = [suggestion('g3', 'lyrics', 's9', 'Atlantic Avenue')];
    db.songs = [];
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions({ suggestionId: 'g3' }));
    expect(await screen.findByText('This song is no longer in the repertoire.')).toBeTruthy();
    expect(screen.queryByText('Couldn’t load the song')).toBeNull();
  });

  it('the suggestions read fails: only the error with Try again, no "Nothing to review", no zero counts (304)', async () => {
    db.rows = [suggestion('g4', 'note', 's4', 'Hoboken Waltz')];
    db.songs = [song('s4', 'Hoboken Waltz')];
    db.failList = 2;
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not load the suggestions.');
    expect(screen.queryByText(/Nothing to review/)).toBeNull();
    const waiting = screen.getByRole('button', { name: /^Waiting/ });
    expect(waiting.textContent).not.toMatch(/0/);
    await act(async () => fireEvent.click(within(alert).getByRole('button', { name: 'Try again' })));
    expect(await screen.findByText('Hoboken Waltz')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
