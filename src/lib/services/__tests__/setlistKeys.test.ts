/** 330: the key a song has in one setlist goes with it into a copy, and only a row that is there counts as saved. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], inserted: [] as Record<string, unknown>[], rpc: [] as Record<string, unknown>[], fail: null as { code?: string; message: string } | null, /** With 340: the save writes the keys itself. */ whole: false, second: 0 }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => ({
    select: () => (db.second++, { eq: async (c: string, v: string) => (db.fail ? { data: null, error: db.fail } : { data: c === 'id' ? db.rows.filter((r) => r.id === v) : db.rows, error: null }) }),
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
    if (db.whole) {
      const left = [...db.rows];
      const rows = (args.p_songs as { song_id: string; key?: string | null }[]).map((e) => {
        const [row] = left.splice(left.findIndex((r) => r.song_id === e.song_id), 1);
        if ('key' in e) row.key = e.key;
        return row;
      });
      const sent = (args.p_songs as object[]).some((e) => 'key' in e);
      return { data: { saved: true, previous: [], rows: rows.map(({ key, ...r }) => (sent ? { ...r, key } : r)) }, error: null };
    }
    return { data: { saved: true, previous: [], rows: [] }, error: null };
  };
  return { getSafeUser: async () => ({ data: { user: { id: 'me' } } }), supabase: { from, rpc, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }), getSession: async () => ({ data: { session: { user: { id: 'me' } } }, error: null }) } }, isDemoMode: false };
});

import { createSetlist, replaceSetlistSongs } from '../songs';
import { saveExistingGigSetlist } from '../gigSetlistSave';
import { saveSetlistKey } from '../setlistKeys';

beforeEach(() => {
  db.rows = [
    { id: 'r1', song_id: 'a', key: null },
    { id: 'r2', song_id: 'b', key: 'E' },
    { id: 'r3', song_id: 'a', key: null },
  ];
  db.inserted = [];
  db.rpc = [];
  db.fail = null;
  db.whole = false;
  db.second = 0;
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

  it('songs loaded into a gig’s setlist bring theirs, over the one its row had, and one with nothing to say of its key says nothing', async () => {
    await replaceSetlistSongs('sl', [{ song_id: 'a', key: 'D' }, { song_id: 'b', key: 'G' }, { id: 'r3', song_id: 'a' }]);
    expect(db.rpc[0].p_songs).toEqual([{ song_id: 'a', set_number: 1, key: 'D' }, { song_id: 'b', set_number: 1, key: 'G' }, { id: 'r3', song_id: 'a', set_number: 1 }]);
    expect(db.rows.map((r) => r.key)).toEqual(['D', 'G', null]);
  });

  it('back to the song’s own; a song sent without a key keeps its row’s', async () => {
    db.rows[0].key = 'D';
    await replaceSetlistSongs('sl', ['a', { song_id: 'b', key: null }]);
    expect(db.rows.map((r) => r.key)).toEqual(['D', null, null]);
  });

  it('the keys could not be written: it is not a save, and sent again it writes them', async () => {
    db.fail = { message: 'Failed to fetch' };
    expect((await replaceSetlistSongs('sl', [{ song_id: 'b', key: 'G' }])).error).toBeTruthy();
    db.fail = null;
    expect((await replaceSetlistSongs('sl', [{ song_id: 'b', key: 'G' }])).error).toBeNull();
    expect(db.rows[1].key).toBe('G');
  });

  it('a database without the column yet: the songs are saved', async () => {
    db.fail = { code: '42703', message: 'column setlist_songs.key does not exist' };
    expect((await replaceSetlistSongs('sl', [{ song_id: 'b', key: 'G' }])).error).toBeNull();
  });
});

/** 340: the songs and their keys are one save. Before it an app closed between the two left the old key on a reused row. */
describe('the keys go in with the songs', () => {
  beforeEach(() => { db.whole = true; });

  it('one request: nothing is read or written after it, and the rows come back with their keys', async () => {
    const res = await replaceSetlistSongs('sl', [{ song_id: 'a', key: 'D' }, { song_id: 'b', key: null }, 'a']);
    expect(db.rpc).toHaveLength(1);
    expect(db.second).toBe(0);
    expect(res.error).toBeNull();
    expect(res.rows?.map((r) => r.key)).toEqual(['D', null, null]);
  });

  it('an empty key is the song’s own, not a text to refuse', async () => {
    await replaceSetlistSongs('sl', [{ song_id: 'b', key: '' }]);
    expect(db.rpc[0].p_songs).toEqual([{ song_id: 'b', set_number: 1, key: null }]);
    expect(db.rows[1].key).toBeNull();
  });

  it('no key to say: none is sent, asked for or changed', async () => {
    const res = await replaceSetlistSongs('sl', ['a', 'b']);
    expect(JSON.stringify([db.rpc, res.rows])).not.toContain('key');
    expect(db.second).toBe(0);
    expect(db.rows.map((r) => r.key)).toEqual([null, 'E', null]);
  });
});

describe('the gig wizard: only the keys that are not what it loaded', () => {
  const loaded = { id: 'sl', songs: [{ id: 'r1', song_id: 'a', set_number: 1, key: null }, { id: 'r2', song_id: 'b', set_number: 1, key: 'E' }, { id: 'r3', song_id: 'a', set_number: 2, key: null }] };

  it('a saved setlist put in its place brings its keys, each song’s first and second time', async () => {
    await saveExistingGigSetlist('sl', [{ song_id: 'a', set_number: 1, key: 'D' }, { song_id: 'b', set_number: 1, key: null }, { song_id: 'a', set_number: 2, key: 'F' }], loaded);
    expect(db.rows.map((r) => r.key)).toEqual(['D', null, 'F']);
    expect(JSON.stringify(db.rpc[0].p_expected)).not.toContain('key');
  });

  it('left as they were: a key somebody else gave one meanwhile stays', async () => {
    db.rows[1].key = 'G';
    await saveExistingGigSetlist('sl', loaded.songs.map(({ song_id, set_number, key }) => ({ song_id, set_number, key })), loaded);
    expect(db.rows.map((r) => r.key)).toEqual([null, 'G', null]);
  });
});
