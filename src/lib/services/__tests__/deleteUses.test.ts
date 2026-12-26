import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Review of Dec 26: a delete kept for later went over what a bandmate did meanwhile, as none of it moves
 * the row's `updated_at`: the song put in a setlist, the kit put on a gig, an item added to it. Invented
 * band and songs (New York).
 */
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ t: {} as Record<string, Record<string, unknown>[]>, gone: [] as string[], down: '', missing: [] as string[] }));
vi.mock('../../supabase', () => {
  const from = (table: string) => {
    const tests: ((r: Row) => boolean)[] = [];
    let del = false;
    const q: Record<string, unknown> = {};
    for (const op of ['select', 'or', 'order', 'limit']) q[op] = () => q;
    q.maybeSingle = () => q;
    q.delete = () => ((del = true), q);
    q.eq = (c: string, v: unknown) => (tests.push((r) => r[c] === v), q);
    q.in = (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q);
    q.then = (ok: (v: unknown) => unknown) => {
      if (db.down === table) return Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }).then(ok);
      if (db.missing.includes(table)) return Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'no table' } }).then(ok);
      const found = (db.t[table] ?? []).filter((r) => tests.every((x) => x(r)));
      if (del) {
        db.gone.push(...found.map((r) => `${table}:${r.id}`));
        db.t[table] = (db.t[table] ?? []).filter((r) => !found.includes(r));
      }
      return Promise.resolve({ data: structuredClone(found), error: null }).then(ok);
    };
    return q;
  };
  return { isDemoMode: false, supabase: { from, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) } }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
vi.mock('../../sessionUser', () => ({ sessionUserId: async () => 'me', newLocalId: () => 'x' }));

import { flushLiveOutbox, queueLiveOp, readLiveOutbox, readRefusedLiveOps, type DeletedUses, type DeletedWhat } from '../../liveOutbox';
import { gearSeen, kitSeen, usesSeen } from '../deleteUses';
import { liveOutboxApi, sendDeleteAgain } from '../liveOutboxApi';
import { setDeviceAccount } from '../../deviceAccount';

const T0 = '2026-12-20T10:00:00+00:00';
const TABLES: Partial<Record<DeletedWhat, string>> = { song: 'songs', setlist: 'setlists', kit: 'gear_kits', gear: 'inventory', todoList: 'task_templates' };
/** Deleted here with no signal, sent later. */
const keep = (what: DeletedWhat, id: string, uses: DeletedUses | null, seen: string | null = T0) =>
  queueLiveOp('me', { kind: 'delete', key: `${what}:${id}`, what, ids: [id], title: 'It', ...(seen ? { seen } : {}), ...(uses ? { uses } : {}) });
const sendAll = () => flushLiveOutbox('me', liveOutboxApi, { force: true });
const gone = (what: DeletedWhat, id: string) => db.gone.includes(`${TABLES[what]}:${id}`);
const asked = () => readRefusedLiveOps('me')[0] as Record<string, unknown> | undefined;

beforeEach(() => {
  localStorage.clear();
  setDeviceAccount('me');
  db.gone = [];
  db.down = '';
  db.missing = [];
  db.t = {
    songs: [{ id: 's1', updated_at: T0 }, { id: 's2', updated_at: T0 }],
    setlists: [{ id: 'sl1', name: 'Wedding main set', updated_at: T0 }, { id: 'sl2', name: 'Late set', updated_at: T0 }],
    setlist_songs: [{ id: 'r1', setlist_id: 'sl1', song_id: 's1', set_number: 1, position: 0, key: null, setlist: { name: 'Wedding main set' } }],
    gear_kits: [{ id: 'k1', name: 'Club PA', notes: null, updated_at: T0 }],
    gear_kit_items: [{ kit_id: 'k1', inventory_id: 'i1', kit: { name: 'Club PA' } }],
    event_gear_kits: [],
    inventory: [{ id: 'i1', updated_at: T0 }, { id: 'i2', updated_at: T0 }],
    task_templates: [{ id: 't1', updated_at: T0 }],
    events: [
      { id: 'g1', title: 'Harbor Hall', event_date: '2099-01-09', status: 'confirmed', setlist_id: null },
      { id: 'g0', title: 'Last summer', event_date: '2020-07-04', status: 'confirmed', setlist_id: null },
      { id: 'gx', title: 'Called off', event_date: '2099-02-01', status: 'cancelled', setlist_id: null },
      { id: 'gr', title: 'Weekly rehearsal', event_date: '2020-07-04', status: 'confirmed', is_recurring: true, recurrence_rule: { frequency: 'weekly', until: '2099-06-01' }, setlist_id: null },
    ],
  };
});
const event = (id: string) => db.t.events.find((e) => e.id === id)!;
const kit = { id: 'k1', band_id: 'b1', name: 'Club PA', notes: null, created_at: T0 };
const links = [{ kit_id: 'k1', inventory_id: 'i1', position: 0 }];

/** What a bandmate did meanwhile, and what is said of it. */
const CASES: [string, DeletedWhat, string, () => Promise<DeletedUses | null> | DeletedUses, () => unknown, object][] = [
  ['a song put in a setlist', 'song', 's1', () => usesSeen('song', 's1'), () => db.t.setlist_songs.push({ id: 'r2', setlist_id: 'sl2', song_id: 's1', setlist: { name: 'Late set' } }), { by: ['Late set'] }],
  ['a song whose setlist is put on a gig', 'song', 's1', () => usesSeen('song', 's1'), () => (event('g1').setlist_id = 'sl1'), { by: ['Harbor Hall (Jan 9)'] }],
  ['a song given its score', 'song', 's1', () => usesSeen('song', 's1'), () => (db.t.song_scores = [{ song_id: 's1', path: 'b1/s1/a.mxl', updated_at: T0 }]), { inside: true }],
  ['a setlist put on a gig', 'setlist', 'sl1', () => usesSeen('setlist', 'sl1'), () => (event('g1').setlist_id = 'sl1'), { by: ['Harbor Hall (Jan 9)'] }],
  ['a setlist put on a rehearsal that goes on', 'setlist', 'sl1', () => usesSeen('setlist', 'sl1'), () => (event('gr').setlist_id = 'sl1'), { by: [expect.stringMatching(/^Weekly rehearsal \(/)] }],
  ['a setlist with a song in another key', 'setlist', 'sl1', () => usesSeen('setlist', 'sl1'), () => (db.t.setlist_songs[0].key = 'Bb'), { inside: true }],
  ['a kit put on a gig', 'kit', 'k1', () => kitSeen(kit, links, []), () => db.t.event_gear_kits.push({ kit_id: 'k1', event_id: 'g1' }), { by: ['Harbor Hall (Jan 9)'] }],
  ['a kit with one more item', 'kit', 'k1', () => kitSeen(kit, links, []), () => db.t.gear_kit_items.push({ kit_id: 'k1', inventory_id: 'i2' }), { inside: true }],
  ['a kit with an item less', 'kit', 'k1', () => kitSeen(kit, links, []), () => (db.t.gear_kit_items = []), { inside: true }],
  ['a kit with another name', 'kit', 'k1', () => kitSeen(kit, links, []), () => (db.t.gear_kits[0].name = 'Big PA'), { inside: true }],
  ['an item put in a kit', 'gear', 'i2', () => gearSeen('i2', links, []), () => db.t.gear_kit_items.push({ kit_id: 'k1', inventory_id: 'i2', kit: { name: 'Club PA' } }), { by: ['Club PA'] }],
  ['an item whose kit is put on a gig', 'gear', 'i1', () => gearSeen('i1', links, []), () => db.t.event_gear_kits.push({ kit_id: 'k1', event_id: 'g1' }), { by: ['Harbor Hall (Jan 9)'] }],
];

describe('a kept delete, and what came meanwhile', () => {
  it.each(CASES)('%s: not deleted, asked with why; "Delete anyway" deletes it', async (_, what, id, seen, meanwhile, since) => {
    keep(what, id, await seen());
    meanwhile();
    await sendAll();
    expect(gone(what, id)).toBe(false);
    expect(readLiveOutbox('me')).toEqual([]);
    expect(asked()).toMatchObject({ kind: 'delete', reason: 'changed', since });
    await sendDeleteAgain('me', readRefusedLiveOps('me')[0]);
    expect(gone(what, id)).toBe(true);
    expect(readRefusedLiveOps('me')).toEqual([]);
  });

  it.each(CASES)('%s, but before it was deleted: deleted, nothing asked', async (_, what, id, _seen, before) => {
    before();
    const uses = what === 'kit' || what === 'gear'
      ? (what === 'kit' ? kitSeen({ ...kit, name: String(db.t.gear_kits[0].name) }, db.t.gear_kit_items as never, db.t.event_gear_kits as never) : gearSeen(id, db.t.gear_kit_items as never, db.t.event_gear_kits as never))
      : await usesSeen(what, id);
    keep(what, id, uses);
    await sendAll();
    expect(gone(what, id)).toBe(true);
    expect(asked()).toBeUndefined();
  });

  it('a gig already played, or called off, is no reason to ask', async () => {
    keep('kit', 'k1', kitSeen(kit, links, []));
    db.t.event_gear_kits.push({ kit_id: 'k1', event_id: 'g0' }, { kit_id: 'k1', event_id: 'gx' });
    await sendAll();
    expect(gone('kit', 'k1')).toBe(true);
  });

  it('kept with no word of what had it: a coming gig that has it now is asked about, a setlist is not', async () => {
    keep('song', 's1', null);
    await sendAll();
    expect(gone('song', 's1')).toBe(true);
    keep('kit', 'k1', null, null);
    db.t.event_gear_kits.push({ kit_id: 'k1', event_id: 'g1' });
    await sendAll();
    expect(gone('kit', 'k1')).toBe(false);
    expect(asked()).toMatchObject({ since: { by: ['Harbor Hall (Jan 9)'] } });
  });

  it('what has it can’t be read: it waits, and is not deleted', async () => {
    keep('song', 's1', await usesSeen('song', 's1'));
    db.down = 'setlist_songs';
    await sendAll();
    expect(gone('song', 's1')).toBe(false);
    expect(readLiveOutbox('me')).toHaveLength(1);
    expect(asked()).toBeUndefined();
  });

  it('a server without scores or pages yet: a song is deleted all the same', async () => {
    db.missing = ['song_scores', 'song_pages'];
    keep('song', 's1', await usesSeen('song', 's1'));
    await sendAll();
    expect(gone('song', 's1')).toBe(true);
  });

  it('an item and its kit, a song and its setlist, deleted one after the other: nothing asked', async () => {
    keep('gear', 'i1', gearSeen('i1', links, []));
    keep('kit', 'k1', kitSeen(kit, links, []));
    keep('song', 's1', await usesSeen('song', 's1'));
    keep('setlist', 'sl1', await usesSeen('setlist', 'sl1'));
    // The database takes them out of what they were in.
    const { remove } = { remove: (table: string, c: string, v: string) => (db.t[table] = db.t[table].filter((r) => r[c] !== v)) };
    const run = liveOutboxApi.delete;
    const cascades = vi.spyOn(liveOutboxApi, 'delete').mockImplementation(async (op, me) => {
      const out = await run.call(liveOutboxApi, op, me);
      if (op.what === 'gear') remove('gear_kit_items', 'inventory_id', op.ids[0]);
      if (op.what === 'song') remove('setlist_songs', 'song_id', op.ids[0]);
      return out;
    });
    await sendAll();
    cascades.mockRestore();
    expect(db.gone).toEqual(['inventory:i1', 'gear_kits:k1', 'songs:s1', 'setlists:sl1']);
    expect(asked()).toBeUndefined();
  });

  it('a to-do list is all in its row: changed, it is asked about; the same, deleted', async () => {
    keep('todoList', 't1', null);
    db.t.task_templates[0].updated_at = '2026-12-26T12:00:00+00:00';
    await sendAll();
    expect(gone('todoList', 't1')).toBe(false);
    await sendDeleteAgain('me', readRefusedLiveOps('me')[0]);
    expect(gone('todoList', 't1')).toBe(true);
  });
});
