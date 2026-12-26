/** A gig deleted with no signal, and what somebody else put in it before the delete was sent: its to-dos, the songs of its own setlist. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const srv = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: null as string | null, deleted: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  getSafeUser: async () => ({ data: { user: { id: 'u-1' } } }),
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: { user: { id: 'u-1' } } } }) },
    rpc: async () => ({ data: [], error: null }),
    from: (table: string) => {
      let rows = srv.tables[table] ?? [];
      const answer = () => (srv.fail === table ? { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } } : { data: structuredClone(rows), error: null });
      const ask: Record<string, unknown> = {
        select: () => ask,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), ask),
        neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), ask),
        gt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) > v)), ask),
        maybeSingle: async () => ({ ...answer(), data: answer().data?.[0] ?? null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok),
      };
      return ask;
    },
  },
}));
vi.mock('@/lib/services/eventDelete', () => ({ EventNotDeleted: class extends Error {}, deleteBandEvent: async (p: unknown) => void srv.deleted(p) }));

import { CHANGED_SINCE, replayDelete, type KeptDelete } from '../keptActionReplay';
import { insideForOff, sendActionAgain } from '../keptActions';
import { songSeen } from '../gigInside';
import { enqueueMutation, getPendingMutations, processSyncQueue, setOfflineQueueUser } from '../syncQueue';
import { queueLiveOp, readRefusedLiveOps } from '@/lib/liveOutbox';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { hold } from '@/lib/heldWrites';
import { songFromRow } from '@/lib/livePack';
import { reportNetworkStatus } from '../networkState';

const AT = '2026-12-26T10:00:00.000Z';
const BEFORE = '2026-12-20T10:00:00.000Z';
const LATER = '2026-12-26T18:00:00.000Z';
const todo = (id: string, title: string, created_at = BEFORE): Row => ({ id, title, created_at, event_id: 'g1' });
const song = (id: string, position: number, key: string | null = null, created_at = BEFORE): Row => ({ id: `r-${id}`, setlist_id: 'sl1', song_id: id, set_number: 1, position, key, created_at, song: { key: 'C' } });
const p = (over: Partial<KeptDelete> = {}): KeptDelete => ({
  eventId: 'g1', title: 'Rooftop Session', opened: { title: 'Rooftop Session' }, asSeen: true, at: AT, setlistId: 'sl1',
  inside: { todos: ['t1'], allTodos: true, songs: [['a', 1, null], ['b', 1, null]] }, ...over,
});

beforeEach(() => {
  localStorage.clear();
  __resetDeviceAccount();
  setDeviceAccount('u-1');
  setOfflineQueueUser('u-1');
  reportNetworkStatus(true);
  srv.fail = null;
  srv.deleted.mockClear();
  srv.tables = {
    events: [{ id: 'g1', title: 'Rooftop Session', status: 'confirmed', setlist_id: 'sl1' }],
    rehearsal_tasks: [todo('t1', 'Book the van')],
    setlists: [{ id: 'sl1', updated_at: BEFORE }],
    setlist_songs: [song('a', 0), song('b', 1)],
  };
});
const stopped = (since: object) => ({ code: CHANGED_SINCE, refused: true, since });

describe('a gig deleted here, and changed inside before the delete is sent', () => {
  it('nothing new: deleted', async () => {
    expect(await replayDelete(p())).toEqual({ ok: true });
    expect(srv.deleted).toHaveBeenCalledTimes(1);
  });
  it('a to-do added by somebody else: not deleted, and it says which', async () => {
    srv.tables.rehearsal_tasks.push(todo('t2', 'Rent a second monitor', LATER));
    await expect(replayDelete(p())).rejects.toMatchObject(stopped({ todos: ['Rent a second monitor'] }));
    expect(srv.deleted).not.toHaveBeenCalled();
    // "Delete anyway".
    expect(await replayDelete(p({ opened: undefined }))).toEqual({ ok: true });
  });
  it.each([
    ['a song added', () => srv.tables.setlist_songs.push(song('c', 2))],
    ['a song taken out', () => srv.tables.setlist_songs.pop()],
    ['another order', () => (srv.tables.setlist_songs = [song('b', 0), song('a', 1)])],
    ['another key', () => (srv.tables.setlist_songs[1].key = 'D')],
  ] as [string, () => unknown][])('%s in its setlist: not deleted, and it says so', async (_, meanwhile) => {
    meanwhile();
    await expect(replayDelete(p())).rejects.toMatchObject(stopped({ setlist: true }));
    expect(srv.deleted).not.toHaveBeenCalled();
  });
  it('not read here before: what came after the delete counts, what was there doesn’t', async () => {
    srv.tables.rehearsal_tasks.push(todo('t0', 'Print the charts'));
    expect(await replayDelete(p({ inside: undefined }))).toEqual({ ok: true });
    srv.tables.rehearsal_tasks.push(todo('t2', 'Rent a second monitor', LATER));
    srv.tables.setlists[0].updated_at = LATER;
    await expect(replayDelete(p({ inside: undefined }))).rejects.toMatchObject(stopped({ todos: ['Rent a second monitor'], setlist: true }));
  });
  it('my own changes, sent just before it: deleted', async () => {
    // Added here with no signal: it lands after the delete was asked for.
    srv.tables.rehearsal_tasks.push(todo('mine', 'Call the venue', LATER));
    srv.tables.setlist_songs.push(song('c', 2, null, LATER));
    srv.tables.setlists[0].updated_at = LATER;
    await enqueueMutation('save_setlist', { setlistId: 'sl1', bandId: 'b1', name: 'Rooftop', songs: ['a', 'b', 'c'].map((song_id) => ({ song_id, set_number: 1, key: null })) });
    const inside = await insideForOff('g1', 'sl1', { todos: ['mine'], songs: [['a', 1, null], ['b', 1, null]] });
    expect(await replayDelete(p({ inside }))).toEqual({ ok: true });
  });
  it('a key written in my setlist that is the song’s own: the same as none', async () => {
    srv.tables.setlist_songs[1].key = 'C';
    expect(await replayDelete(p({ inside: { todos: ['t1'], allTodos: true, songs: [['a', 1, null], ['b', 1, 'C']] } }))).toEqual({ ok: true });
  });
  it('a to-do of it I deleted, a song deleted here, my order from the stage, all on their way: no reason to ask', async () => {
    hold({ kind: 'delete', key: 'todo:t1', what: 'todo', ids: ['t1'], title: 'Book the van' });
    hold({ kind: 'delete', key: 'song:b', what: 'song', ids: ['b'], title: 'Ferry Lights' });
    queueLiveOp('u-1', { kind: 'order', setlistId: 'sl1', rows: [], before: [] });
    srv.tables.setlist_songs.push(song('c', 2));
    expect(await replayDelete(p({ inside: { todos: [], allTodos: true, songs: [['c', 1, null], ['a', 1, null]] } }))).toEqual({ ok: true });
  });
  it('a setlist another gig plays too stays, one already gone can’t be lost: no reason to ask', async () => {
    srv.tables.setlist_songs.pop();
    srv.tables.events.push({ id: 'g2', setlist_id: 'sl1' });
    expect(await replayDelete(p())).toEqual({ ok: true });
    srv.tables.events.pop();
    srv.tables.setlists = [];
    expect(await replayDelete(p())).toEqual({ ok: true });
  });
  it.each(['rehearsal_tasks', 'setlists', 'setlist_songs'])('%s can’t be read: nothing is decided, it is tried again', async (table) => {
    srv.fail = table;
    await expect(replayDelete(p())).rejects.toMatchObject({ message: 'TypeError: Failed to fetch' });
    expect(srv.deleted).not.toHaveBeenCalled();
  });
  it('the songs as the page has them read the same as their rows, in a key of their own too', async () => {
    srv.tables.setlist_songs[1].key = 'Bb';
    const songs = srv.tables.setlist_songs.map((r) => songSeen(songFromRow(r, '')));
    expect(songs).toEqual([['a', 1, null], ['b', 1, 'Bb']]);
    expect(await replayDelete(p({ inside: { songs, todos: ['t1'], allTodos: true } }))).toEqual({ ok: true });
  });
  it('it goes to "Not saved" with why, and "Delete anyway" sends it', async () => {
    srv.tables.rehearsal_tasks.push(todo('t2', 'Rent a second monitor', LATER));
    await enqueueMutation('delete_event', p());
    await processSyncQueue();
    const [refused] = readRefusedLiveOps('u-1');
    expect(refused).toMatchObject({ kind: 'action', what: 'delete', reason: 'changed', since: { todos: ['Rent a second monitor'] } });
    await sendActionAgain('u-1', refused);
    await vi.waitFor(async () => { await processSyncQueue(); expect(srv.deleted).toHaveBeenCalledTimes(1); });
    expect(await getPendingMutations()).toEqual([]);
  });
});
