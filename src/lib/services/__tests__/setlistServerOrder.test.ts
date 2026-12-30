import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 366: the server compares `expected` in its own order (set_number, then position). The app shows the Spares
 * last, whatever their number (an older app can add a set after them): what is expected still goes in the
 * server's order, or every save from then on reads "changed meanwhile".
 */
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: { rpc, from: () => ({}) }, getSafeUser: async () => ({ data: { user: null } }) }));

import { replaceSetlistSongs, saveStageOrder, setlistMatches } from '../songs';
import { sameRows } from '@/lib/setlistOver';
import { savedOrder } from '@/lib/offline/repertoire';
import { setlistShown } from '@/lib/setlistSeconds';
import type { KeptSetlist } from '@/lib/offline/repertoire';

// As shown: Set 1, the set an older app added (3), and the Spares (2) last.
const shown = [{ id: 'r1', song_id: 'a', set_number: 1 }, { id: 'r3', song_id: 'c', set_number: 3 }, { id: 'r2', song_id: 'b', set_number: 2 }];
const stored = [shown[0], shown[2], shown[1]];

beforeEach(() => {
  rpc.mockReset();
});

describe('what a save expects, in the server’s order', () => {
  it('replaceSetlistSongs sends expected by set number; what is written stays as shown', async () => {
    rpc.mockResolvedValue({ data: { previous: [], rows: [{ id: 'r1', key: null }] }, error: null });
    await replaceSetlistSongs('l', shown, { expected: { songs: shown } });
    const sent = rpc.mock.calls[0][1];
    expect(sent.p_expected.songs.map((s: { id: string }) => s.id)).toEqual(['r1', 'r2', 'r3']);
    expect(sent.p_songs.map((s: { id: string }) => s.id)).toEqual(['r1', 'r3', 'r2']);
  });

  it('the same songs in the two orders are the same setlist', () => {
    expect(sameRows(stored, shown)).toBe(true);
    expect(setlistMatches({ name: 'n', songs: stored }, { name: 'n', songs: shown })).toBe(true);
    expect(sameRows(stored, [shown[1], shown[0], shown[2]].map((s) => ({ ...s, set_number: 1 })))).toBe(false);
  });

  it('a Live order sent before, its answer lost, is saved', async () => {
    rpc.mockResolvedValue({ data: { conflict: true, current: { name: 'n', songs: stored } }, error: null });
    const res = await saveStageOrder('l', shown, shown.map((s) => ({ id: s.id, songId: s.song_id, setNumber: s.set_number })));
    expect(res.error).toBeNull();
  });
});

// The database answers a save with ids and places only: the list kept on the phone must still know the Spares.
describe('a saved setlist’s count, right after the save', () => {
  it('leaves the Spares out, without waiting for the list to be read again', async () => {
    rpc.mockResolvedValue({ data: { previous: [], rows: [{ id: 'r1', song_id: 'a', set_number: 1, position: 1, key: null }, { id: 'r2', song_id: 'b', set_number: 2, position: 2, key: null }] }, error: null });
    const res = await replaceSetlistSongs('l', [{ id: 'r1', song_id: 'a', set_number: 1, set_name: null, spare: false }, { song_id: 'b', set_number: 2, set_name: null, spare: true }]);
    const list = { id: 'l', ...savedOrder({ id: 'l', rows: [] } as unknown as KeptSetlist, res.rows, 1) } as KeptSetlist;
    expect(setlistShown(list, new Map([['a', { duration_seconds: 60 }], ['b', { duration_seconds: 90 }]]))).toEqual({ count: 1, seconds: 60 });
  });
});
