/** 330: the key a song has in one setlist goes with it into a copy, and only a row that is there counts as saved. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], inserted: [] as Record<string, unknown>[], rpc: [] as Record<string, unknown>[] }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => ({
    select: () => ({ eq: async (c: string, v: string) => ({ data: c === 'id' ? db.rows.filter((r) => r.id === v) : db.rows, error: null }) }),
    insert: (x: unknown) => {
      if (table === 'setlist_songs') {
        db.inserted.push(...(x as Record<string, unknown>[]));
        return Promise.resolve({ error: null });
      }
      return { select: () => ({ single: async () => ({ data: { id: 'copy' }, error: null }) }) };
    },
    update: (patch: Record<string, unknown>) => ({
      eq: (_: string, id: string) => {
        const hit = db.rows.filter((r) => r.id === id);
        hit.forEach((r) => Object.assign(r, patch));
        const answer = { data: hit.map((r) => ({ id: r.id })), error: null };
        const written = { select: async () => answer };
        return Object.assign(Promise.resolve(answer), written, { is: () => written, eq: () => written });
      },
    }),
  });
  const rpc = async (_: string, args: Record<string, unknown>) => {
    db.rpc.push(args);
    return { data: { saved: true, previous: [], rows: [] }, error: null };
  };
  return { getSafeUser: async () => ({ data: { user: { id: 'me' } } }), supabase: { from, rpc, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }), getSession: async () => ({ data: { session: { user: { id: 'me' } } }, error: null }) } }, isDemoMode: false };
});

import { createSetlist, replaceSetlistSongs } from '../songs';
import { saveSetlistKey } from '../setlistKeys';

beforeEach(() => {
  db.rows = [
    { id: 'r1', song_id: 'a', key: null },
    { id: 'r2', song_id: 'b', key: 'E' },
    { id: 'r3', song_id: 'a', key: null },
  ];
  db.inserted = [];
  db.rpc = [];
});

describe('a key only for one setlist', () => {
  it('is written on its row; a row that is gone is not a save', async () => {
    expect((await saveSetlistKey('r1', 'D', [null])).error).toBeNull();
    expect(db.rows[0].key).toBe('D');
    expect((await saveSetlistKey('gone', 'D', [null])).error).toBeTruthy();
  });

  it('a copy has it, and a song without one never names the column', async () => {
    await createSetlist({ band_id: 'b', name: 'Copy' }, [{ song_id: 'a', position: 1, set_number: 1, key: 'D' }, { song_id: 'b', position: 2, set_number: 1 }]);
    expect(db.inserted.map((r) => r.key)).toEqual(['D', undefined]);
    expect(db.inserted[1]).not.toHaveProperty('key');
  });

  it('songs loaded into a gig’s setlist bring theirs; a row’s own key stays, and 188 is asked for nothing new', async () => {
    await replaceSetlistSongs('sl', [{ song_id: 'a', key: 'D' }, { song_id: 'b', key: 'G' }, { id: 'r3', song_id: 'a', key: 'F' }]);
    expect(JSON.stringify(db.rpc[0].p_songs)).not.toContain('key');
    expect(db.rows.map((r) => r.key)).toEqual(['D', 'E', null]);
  });
});
