import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent, within, waitFor } from '@testing-library/react';

// Dec 20 feedback 60 and 304: "couldn't load" is not "gone" nor "nothing".
// 60: the songs read fails: the suggestion says it couldn't load the song,
// with Try again, never "no longer in the repertoire". 304: the suggestions
// read fails: only the error with Try again, no "Nothing to review", no
// zero counts. Made-up New York songs.
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ admin: true, one: null as Row | null, rows: [] as Row[], songs: [] as Row[], failSongs: 0, failList: 0 }));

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
  getSongSuggestion: async () => ({ data: db.one, error: null }),
  reviewSongSuggestion: async (s: { id: string }, decision: string) => {
    db.rows = db.rows.map((r) => (r.id === s.id ? { ...r, status: decision === 'reject' ? 'rejected' : 'accepted' } : r));
    return { error: null };
  },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, isAdmin: db.admin }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin-1' } }), useOptionalAuth: () => ({ user: { id: 'admin-1' } }) }));

import { SongSuggestionsView } from '../SongSuggestionsView';
import { runGuarded } from '@/lib/unsavedGuard';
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
  Object.assign(db, { admin: true, one: null, failSongs: 0, failList: 0 });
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
    expect(alert.textContent).toContain('Couldn’t load the suggestions.');
    expect(screen.queryByText(/Nothing to review/)).toBeNull();
    const waiting = screen.getByRole('button', { name: /^Waiting/ });
    expect(waiting.textContent).not.toMatch(/0/);
    await act(async () => fireEvent.click(within(alert).getByRole('button', { name: 'Try again' })));
    expect(await screen.findByText('Hoboken Waltz')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('opened from a notification', () => {
  it('one Back: to where it was opened from, not through the list', async () => {
    db.rows = [suggestion('g1', 'lyrics', 's1', 'Ferry Lights'), suggestion('g2', 'note', 's1', 'Hoboken Waltz')];
    db.songs = [song('s1', 'Ferry Lights')];
    const leave = vi.fn();
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions({ suggestionId: 'g1', leave }));
    await screen.findByText('Lyrics correction');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Hoboken Waltz')).toBeNull();
  });

  it('a row: title, artist, then the key and what is suggested (owner, Dec 26)', async () => {
    db.rows = [suggestion('g1', 'new_song', 's1', 'Ferry Lights')];
    db.songs = [{ ...song('s1', 'Ferry Lights'), key: 'C' }];
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions());
    expect((await screen.findByText('Ferry Lights')).closest('button')!.textContent).toMatch(/^Ferry LightsThe Hudson LineCNew song/);
  });

  it('opened from its list: Back is the list', async () => {
    db.rows = [suggestion('g1', 'lyrics', 's1', 'Ferry Lights'), suggestion('g2', 'note', 's1', 'Hoboken Waltz')];
    db.songs = [song('s1', 'Ferry Lights')];
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions());
    fireEvent.click(await screen.findByText('Ferry Lights'));
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Hoboken Waltz')).toBeTruthy();
  });

  it.each([['Accept', 'Accepted. The whole band has it now.'], ['Reject', 'Jordan Lee will see your answer.']])('%s says what happened, on the list with the next one to answer', async (name, words) => {
    db.rows = [suggestion('g1', 'lyrics', 's1', 'Ferry Lights'), suggestion('g2', 'note', 's1', 'Hoboken Waltz')];
    db.songs = [song('s1', 'Ferry Lights')];
    const said: string[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', hear);
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions());
    fireEvent.click(await screen.findByText('Ferry Lights'));
    fireEvent.click(await screen.findByRole('button', { name }));
    expect(await screen.findByText('Hoboken Waltz')).toBeTruthy();
    expect(said).toEqual([words]);
    await waitFor(() => expect(screen.queryByText('Ferry Lights')).toBeNull());
    window.removeEventListener('bw:toast', hear);
  });

  it('accepted from its notification: back to where it was tapped, never asked about the edits just accepted', async () => {
    db.rows = [suggestion('g1', 'lyrics', 's1', 'Ferry Lights')];
    db.songs = [song('s1', 'Ferry Lights')];
    const leave = vi.fn();
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions({ suggestionId: 'g1', leave: () => runGuarded(leave) }));
    fireEvent.click(await screen.findByRole('button', { name: 'Accept with changes' }));
    fireEvent.change(screen.getByRole('textbox', { name: /Text after your changes/ }), { target: { value: 'Under the Verrazzano lights' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accept with these changes' }));
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Keep your edits?')).toBeNull();
  });

  it('a member: one that is not theirs is never a row above "Waiting 0"', async () => {
    Object.assign(db, { admin: false, rows: [], songs: [song('s1', 'Ferry Lights')], one: suggestion('g1', 'lyrics', 's1', 'Ferry Lights') });
    render(<SongSuggestionsView />);
    act(() => openSongSuggestions({ suggestionId: 'g1' }));
    expect(await screen.findByText(/Nothing waiting/)).toBeTruthy();
    expect(screen.queryByText('Ferry Lights')).toBeNull();
    expect(screen.getByRole('button', { name: /Waiting/ }).textContent).toContain('0');
  });
});
