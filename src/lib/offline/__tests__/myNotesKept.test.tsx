import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// Made-up songs and notes. The server answers with `net.notes`, or not at all.
const net = vi.hoisted(() => ({ on: true, notes: [] as Record<string, unknown>[], /** Songs I can read. */ songs: ['paper-boats', 'night-ferry'] }));
vi.mock('../../supabase', () => {
  const query = (table: string) => {
    const eq: Record<string, unknown> = {};
    let onlyRead = false;
    const b: any = { select: (cols: string) => ((onlyRead = /songs!inner/.test(cols)), b), order: () => b, range: () => b, in: () => b, eq: (k: string, v: unknown) => ((eq[k] = v), b) };
    b.then = (ok: (v: unknown) => void) =>
      ok(
        net.on
          ? { data: table === 'song_personal_notes' ? net.notes.filter((n) => (!eq.song_id || n.song_id === eq.song_id) && (!onlyRead || net.songs.includes(String(n.song_id)))).map((n) => (onlyRead ? { ...n, song: { id: n.song_id } } : n)) : [], error: null }
          : { data: null, error: { message: 'TypeError: Failed to fetch' } },
      );
    return b;
  };
  const session = { user: { id: 'u-a' } };
  return {
    isDemoMode: false,
    supabase: { from: query, auth: { getSession: async () => ({ data: { session } }), getUser: async () => ({ data: { user: session.user } }) } },
    getSessionOfflineSafe: async () => ({ session, offline: false }),
  };
});
vi.mock('../../livePackStore', () => ({ personalFromPacks: async () => null }));

import { setDeviceAccount } from '../../deviceAccount';
import { usePersonalLayer } from '../../services/personalLayer';
import { keepMyNotes, keptSongNotes } from '../myNotesKept';

const note = (id: string, song_id: string, body: string) => ({ id, song_id, body, anchor: { type: 'song' }, created_at: `2026-12-0${id.slice(1)}T10:00:00Z`, updated_at: null });

beforeEach(() => {
  localStorage.clear();
  net.on = true;
  net.songs = ['paper-boats', 'night-ferry'];
  net.notes = [note('n1', 'paper-boats', 'Soft here'), note('n2', 'night-ferry', 'Capo 2')];
  setDeviceAccount('u-a');
});

describe('my notes with no signal, on a song in no saved gig', () => {
  it('are there though the song was never opened here', async () => {
    await keepMyNotes();
    net.on = false;
    const { result } = renderHook(() => usePersonalLayer('paper-boats'));
    await waitFor(() => expect(result.current.notes.map((n) => n.body)).toEqual(['Soft here']));
  });

  it('a note changed on its page is kept as it is now, the others stay', async () => {
    await keepMyNotes();
    net.notes = [note('n1', 'paper-boats', 'Brushes only'), note('n2', 'night-ferry', 'Capo 2')];
    const { result, unmount } = renderHook(() => usePersonalLayer('paper-boats'));
    await waitFor(() => expect(result.current.notes.map((n) => n.body)).toEqual(['Brushes only']));
    unmount();
    await waitFor(async () => expect((await keptSongNotes('paper-boats'))?.map((n) => n.body)).toEqual(['Brushes only']));
    expect((await keptSongNotes('night-ferry'))?.map((n) => n.body)).toEqual(['Capo 2']);
  });

  it('a failed read leaves the copy as it was, and another account has none of it', async () => {
    await keepMyNotes();
    net.on = false;
    await keepMyNotes();
    expect(await keptSongNotes('night-ferry')).toHaveLength(1);
    setDeviceAccount('u-b');
    expect(await keptSongNotes('night-ferry')).toBeNull();
  });

  it('out of a band: the notes on its songs don’t come back at the next opening', async () => {
    await keepMyNotes();
    net.songs = ['night-ferry'];
    await keepMyNotes();
    await waitFor(async () => expect((await keptSongNotes('paper-boats')) ?? []).toEqual([]));
    expect((await keptSongNotes('night-ferry'))?.[0]).toEqual(note('n2', 'night-ferry', 'Capo 2'));
  });
});
