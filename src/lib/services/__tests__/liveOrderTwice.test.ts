import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A setlist on a small server that saves only over what it holds (188). `lose`: the save lands, its answer doesn't come. */
type Row = { id: string; song_id: string; set_number: number };
const db = vi.hoisted(() => ({ rows: [] as { id: string; song_id: string; set_number: number }[], lose: 0, during: null as null | (() => void), saves: 0 }));
vi.mock('../../supabase', () => {
  const session = { user: { id: 'u-a' } };
  const q: any = {};
  for (const k of ['select', 'eq', 'in', 'order', 'update', 'insert']) q[k] = () => q;
  q.then = (ok: (v: unknown) => void) => ok({ data: [], error: null });
  return {
    isDemoMode: false,
    getSafeUser: async () => session.user,
    getSessionOfflineSafe: async () => ({ session, offline: false }),
    supabase: {
      from: () => q,
      auth: { getSession: async () => ({ data: { session } }), getUser: async () => ({ data: { user: session.user } }) },
      rpc: async (fn: string, a: { p_songs: Partial<Row>[]; p_expected?: { songs: Partial<Row>[] } }) => {
        if (fn !== 'bw_save_setlist_songs') return { data: null, error: null };
        db.saves += 1;
        const key = (l: Partial<Row>[]) => JSON.stringify(l.map((r) => [r.song_id, r.set_number ?? 1]));
        if (a.p_expected && key(a.p_expected.songs) !== key(db.rows)) return { data: { conflict: true, current: { name: 'Rooftop set', songs: db.rows } }, error: null };
        const previous = db.rows;
        db.rows = a.p_songs.map((s, i) => ({ id: s.id ?? `new-${i}`, song_id: s.song_id!, set_number: s.set_number ?? 1 }));
        db.during?.();
        db.during = null;
        if (db.lose > 0) {
          db.lose -= 1;
          throw new TypeError('Failed to fetch');
        }
        return { data: { previous, rows: db.rows }, error: null };
      },
    },
  };
});
vi.mock('../setlistNotify', () => ({ notifySetlistSaved: async () => {} }));

import { flushLiveOutbox, queueLiveOp, readLiveOutbox, readRefusedLiveOps, type LiveOp } from '../../liveOutbox';
import { waitingLiveOrder, versionsUnder } from '../../offline/liveOrderKept';
import { saveSetlistOrQueue } from '../../offline/repertoireQueue';
import { liveOutboxApi } from '../liveOutboxApi';

const seen = (ids: string) => [...ids].map((id) => ({ id, songId: `song-${id}`, setNumber: 1 }));
const order = (ids: string, before: string): LiveOp => ({ kind: 'order', setlistId: 'sl', rows: [...ids].map((id, i) => ({ id, setlist_id: 'sl', song_id: `song-${id}`, position: i + 1, set_number: 1 })), before: seen(before) });
const server = () => db.rows.map((r) => r.id).join('');
const rows = (ids: string): Row[] => [...ids].map((id) => ({ id, song_id: `song-${id}`, set_number: 1 }));
const send = () => flushLiveOutbox('u-a', liveOutboxApi, { force: true });

beforeEach(() => {
  localStorage.clear();
  Object.assign(db, { rows: rows('abc'), lose: 0, during: null, saves: 0 });
});

describe('a second order of mine is never "changed by someone else"', () => {
  it('the first landed, its answer was lost: the second goes over it', async () => {
    queueLiveOp('u-a', order('bac', 'abc'));
    db.lose = 1;
    await send();
    expect(server()).toBe('bac');
    queueLiveOp('u-a', order('cba', 'bac'));
    await send();
    expect(server()).toBe('cba');
    expect(readRefusedLiveOps('u-a')).toEqual([]);
    expect(readLiveOutbox('u-a')).toEqual([]);
  });

  it('moved again while the first is on its way: the second goes after it', async () => {
    queueLiveOp('u-a', order('bac', 'abc'));
    db.during = () => queueLiveOp('u-a', order('cba', 'bac'));
    await send();
    expect(server()).toBe('cba');
    expect(readRefusedLiveOps('u-a')).toEqual([]);
  });

  it('somebody else’s order is still never written over: refused once, with the newest of mine', async () => {
    queueLiveOp('u-a', order('bac', 'abc'));
    db.lose = 1;
    await send();
    queueLiveOp('u-a', order('cba', 'bac'));
    db.rows = rows('cab');
    await send();
    expect(server()).toBe('cab');
    expect(readRefusedLiveOps('u-a')).toMatchObject([{ kind: 'order', reason: 'changed', rows: [{ id: 'c' }, { id: 'b' }, { id: 'a' }] }]);
  });
});

describe('a song added or removed on its page while an order made in Live waits', () => {
  const save = (songs: string, shown: string) =>
    saveSetlistOrQueue({ setlistId: 'sl', bandId: 'b1', name: 'Rooftop Session', keepName: true, songs: rows(songs), expected: { songs: rows(shown) } as never, mine: versionsUnder(waitingLiveOrder('u-a', 'sl')!), owner: 'u-a' });

  it.each([['not sent yet', 'abc'], ['landed, its answer lost', 'bac']])('the order %s: saved with it, not refused', async (_what, held) => {
    queueLiveOp('u-a', order('bac', 'abc'));
    db.rows = rows(held);
    const res = await save('bc', 'bac');
    expect(res.conflict).toBeUndefined();
    expect(server()).toBe('bc');
  });

  it('changed by somebody else: refused, nothing written', async () => {
    queueLiveOp('u-a', order('bac', 'abc'));
    db.rows = rows('cab');
    expect((await save('bc', 'bac')).conflict).toBeTruthy();
    expect(server()).toBe('cab');
  });
});
