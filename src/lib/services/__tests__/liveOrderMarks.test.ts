/** 366: a Live order that waits never writes over set names or Spares given meanwhile, and changes none itself. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const server = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('../../supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ order: async () => ({ data: server.rows, error: null }) }) }) }) }) },
}));
vi.mock('../../sessionUser', () => ({ sessionUserId: async () => 'u-admin' }));
vi.mock('../setlistNotify', () => ({ notifySetlistSaved: async () => {}, diffSetlist: () => null }));
vi.mock('../songs', async (original) => ({ ...(await original<typeof import('../songs')>()), replaceSetlistSongs: vi.fn(async () => ({ error: null })) }));

import { liveOutboxApi, applyMyOrder } from '../liveOutboxApi';
import { replaceSetlistSongs } from '../songs';
import { overMine } from '../../setlistOver';
import { seenRows } from '../../offline/liveOrderKept';
import { seenOf, type OrderRow } from '../../liveOutbox';

const row = (id: string, position: number, set_number: number, set_name: string | null, spare = false): OrderRow =>
  ({ id, setlist_id: 'list-1', song_id: `song-${id}`, position, set_number, set_name, spare });
const MINE = [row('b', 1, 1, 'Warm-up'), row('a', 2, 1, 'Warm-up'), row('c', 3, 2, null, true)];

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('a waiting Live order and the set names (366)', () => {
  it('is sent only over the names and Spares it was made on', async () => {
    const before = seenOf([row('a', 1, 1, 'Warm-up'), row('b', 2, 1, 'Warm-up'), row('c', 3, 2, null, true)]);
    await liveOutboxApi.order({ kind: 'order', setlistId: 'list-1', rows: MINE, before }, 'u-admin');
    expect(vi.mocked(replaceSetlistSongs).mock.calls[0][2]?.expected?.songs).toMatchObject([
      { id: 'a', set_name: 'Warm-up', spare: false },
      { id: 'b', set_name: 'Warm-up', spare: false },
      { id: 'c', set_name: null, spare: true },
    ]);
  });

  it('“use my order” keeps the names the setlist has now', async () => {
    server.rows = [
      { id: 'a', song_id: 'song-a', set_number: 1, position: 1, set_name: 'Late' },
      { id: 'b', song_id: 'song-b', set_number: 1, position: 2, set_name: 'Late' },
      { id: 'c', song_id: 'song-c', set_number: 2, position: 3, spare: true },
    ];
    await applyMyOrder('u-admin', { kind: 'order', setlistId: 'list-1', rows: MINE, before: [] });
    const [, entries, opts] = vi.mocked(replaceSetlistSongs).mock.calls[0];
    expect(entries).toMatchObject([
      { id: 'b', set_name: 'Late', spare: false },
      { id: 'a', set_name: 'Late', spare: false },
      { id: 'c', set_name: null, spare: true },
    ]);
    expect(opts?.expected?.songs).toMatchObject([{ set_name: 'Late' }, { set_name: 'Late' }, { spare: true }]);
  });

  it('and sends none when the setlist has none any more', async () => {
    server.rows = [
      { id: 'a', song_id: 'song-a', set_number: 1, position: 1 },
      { id: 'b', song_id: 'song-b', set_number: 1, position: 2 },
      { id: 'c', song_id: 'song-c', set_number: 2, position: 3 },
    ];
    await applyMyOrder('u-admin', { kind: 'order', setlistId: 'list-1', rows: MINE, before: [] });
    expect(JSON.stringify(vi.mocked(replaceSetlistSongs).mock.calls[0][1])).not.toMatch(/spare|set_name/);
  });

  it('and never brings back Spares an admin put into the show meanwhile', async () => {
    server.rows = [
      { id: 'a', song_id: 'song-a', set_number: 1, position: 1, set_name: 'Late' },
      { id: 'b', song_id: 'song-b', set_number: 1, position: 2, set_name: 'Late' },
      { id: 'c', song_id: 'song-c', set_number: 1, position: 3, set_name: 'Late' },
    ];
    await applyMyOrder('u-admin', { kind: 'order', setlistId: 'list-1', rows: MINE, before: [] });
    expect(vi.mocked(replaceSetlistSongs).mock.calls[0][1]).toMatchObject([{ spare: false }, { spare: false }, { id: 'c', spare: false }]);
  });

  it('a name given meanwhile is not taken for an order of mine that landed', async () => {
    const mine = seenRows(seenOf(MINE));
    const now = mine.map(({ set_name, spare, ...r }) => ({ ...r, ...(set_name ? { set_name: 'Late' } : {}), ...(spare ? { spare } : {}) }));
    const save = vi.fn(async (_expected: { songs: typeof mine }) => ({ error: null, conflict: { songs: now } }));
    await overMine(save, { songs: [...mine].reverse() }, [mine], [...mine].reverse());
    expect(save).toHaveBeenCalledTimes(1);
  });
});
