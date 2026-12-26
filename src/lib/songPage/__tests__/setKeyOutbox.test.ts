/**
 * A key for one setlist (330) closed in with the app: kept on the device, sent once when it opens again, by
 * its own account, over the key it had only. Invented songs (New York).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  session: 'nora' as string | null,
  rows: [] as { id: string; key: string | null }[],
  writes: 0,
  /** What the next write does: lands and says so; lands, the answer lost; never leaves; an error. */
  next: [] as ('lost' | 'offline' | 'locked' | { code: string })[],
}));
vi.mock('../../supabase', () => {
  const from = (table: string) => {
    const where: [string, unknown][] = [];
    let patch: Record<string, unknown> | null = null;
    const q = {
      update: (p: Record<string, unknown>) => ((patch = p), q),
      select: () => q,
      eq: (c: string, v: unknown) => (where.push([c, v]), q),
      is: (c: string, v: unknown) => (where.push([c, v]), q),
      then: (ok: (v: unknown) => void) => {
        if (table !== 'setlist_songs') throw new Error(table);
        const hit = db.rows.filter((r) => where.every(([c, v]) => (r as Record<string, unknown>)[c] === v));
        if (!patch) return ok({ data: hit.map((r) => ({ key: r.key })), error: null });
        db.writes++;
        const how = db.next.shift();
        if (how === 'offline') return ok({ data: null, error: new TypeError('Failed to fetch') });
        if (how === 'locked') return ok({ data: [], error: null });
        if (typeof how === 'object') return ok({ data: null, error: how });
        const ids = hit.map((r) => ({ id: r.id }));
        hit.forEach((r) => Object.assign(r, patch));
        ok(how === 'lost' ? { data: null, error: new TypeError('Failed to fetch') } : { data: ids, error: null });
      },
    };
    return q;
  };
  return { isDemoMode: false, supabase: { from }, getSessionOfflineSafe: async () => ({ session: db.session ? { user: { id: db.session } } : null, offline: false }) };
});
const kept = vi.hoisted(() => ({ has: null as unknown }));
vi.mock('../../offline/repertoire', () => ({ readRepertoire: async () => kept.has, keepRepertoire: async (_u: string, _b: string, v: unknown) => void (kept.has = v) }));

import { setDeviceAccount } from '../../deviceAccount';
import { flushLiveOutbox, keepQueuedAsRefused, queueLiveOp, readLiveOutbox, readRefusedLiveOps } from '../../liveOutbox';
import { liveOutboxApi, sendKeyAgain, sendKeys } from '../../services/liveOutboxApi';
import { SET_KEY_EVENT, withMyKeys } from '../setKeyOutbox';

const change = (was: string | null, key: string | null) => queueLiveOp('nora', { kind: 'setKey', rowId: 'r1', bandId: 'b1', title: 'Ferry Lights', set: 'Rooftop set', own: 'C', was, key });
const flush = () => flushLiveOutbox('nora', liveOutboxApi, { force: true });
const there = () => db.rows[0]?.key;
let told: unknown[] = [];
window.addEventListener(SET_KEY_EVENT, (e) => told.push((e as CustomEvent).detail));

beforeEach(() => {
  localStorage.clear();
  setDeviceAccount(null);
  setDeviceAccount('nora');
  Object.assign(db, { session: 'nora', rows: [{ id: 'r1', key: null }], writes: 0, next: [] });
  kept.has = { songs: [], savedAt: 1, setlists: [{ id: 'sl', rows: [{ id: 'r1', key: null }, { id: 'r2', key: 'E' }] }] };
  told = [];
});

describe('a setlist’s key on its way', () => {
  it('kept while there is no answer, sent once when there is one', async () => {
    change(null, 'D');
    db.next = ['offline'];
    await flush();
    expect(readLiveOutbox('nora')).toHaveLength(1);
    expect(withMyKeys([{ id: 'r1', key: null }, { id: 'r2', key: 'E' }])).toEqual([{ id: 'r1', key: 'D' }, { id: 'r2', key: 'E' }]);
    await flush();
    await flush();
    expect(there()).toBe('D');
    expect(db.writes).toBe(2);
    expect(readLiveOutbox('nora')).toEqual([]);
    expect(told).toEqual([{ rowId: 'r1', key: 'D' }]);
    // The copy that opens first has it too.
    expect(kept.has).toMatchObject({ setlists: [{ rows: [{ id: 'r1', key: 'D' }, { id: 'r2', key: 'E' }] }] });
  });

  it('a list asked for before the answer doesn’t bring the old key back', async () => {
    const asked = Date.now();
    change(null, 'D');
    await sendKeys();
    expect(withMyKeys([{ id: 'r1', key: null }], asked)).toEqual([{ id: 'r1', key: 'D' }]);
    expect(withMyKeys([{ id: 'r1', key: 'E' }], Date.now() + 1)).toEqual([{ id: 'r1', key: 'E' }]);
  });

  it('it landed and the answer was lost: saved, nothing said', async () => {
    change(null, 'D');
    db.next = ['lost'];
    await flush();
    expect(there()).toBe('D');
    await flush();
    expect(readLiveOutbox('nora')).toEqual([]);
    expect(readRefusedLiveOps('nora')).toEqual([]);
  });

  it('changed again after one whose answer was lost: over mine, not taken for somebody else’s', async () => {
    change(null, 'D');
    db.next = ['lost'];
    await flush();
    change('D', 'E');
    await flush();
    expect(there()).toBe('E');
    // And back to the song's own.
    change('E', 'F');
    db.next = ['lost'];
    await flush();
    change('F', 'E');
    await flush();
    expect(there()).toBe('E');
    expect(readRefusedLiveOps('nora')).toEqual([]);
  });

  it('somebody else’s key meanwhile stays; mine can go over it by hand', async () => {
    change(null, 'D');
    db.rows[0].key = 'A';
    await flush();
    expect(there()).toBe('A');
    expect(told).toEqual([{ rowId: 'r1', key: 'A' }]);
    const [mine] = readRefusedLiveOps('nora');
    expect(mine).toMatchObject({ kind: 'setKey', key: 'D', theirs: 'A', reason: 'changed' });
    await sendKeyAgain('nora', mine);
    expect(there()).toBe('D');
    expect(readRefusedLiveOps('nora')).toEqual([]);
  });

  it('the song is no longer in the setlist: nothing comes back, and it is said', async () => {
    change(null, 'D');
    db.rows = [];
    await flush();
    expect(readLiveOutbox('nora')).toEqual([]);
    const [mine] = readRefusedLiveOps('nora');
    expect(mine).toMatchObject({ kind: 'setKey', reason: 'changed' });
    expect(mine).not.toHaveProperty('theirs');
  });

  it('no longer an admin: the key it had, and not saved', async () => {
    change(null, 'D');
    db.next = ['locked'];
    await flush();
    expect(told).toEqual([{ rowId: 'r1', key: null }]);
    expect(readRefusedLiveOps('nora')[0]).toMatchObject({ kind: 'setKey', why: 'refused' });
    expect(readRefusedLiveOps('nora')[0]).not.toHaveProperty('reason');
  });

  it('another account on this device: never sent as them, waits for its own', async () => {
    change(null, 'D');
    db.session = 'sam';
    setDeviceAccount('sam');
    await sendKeys();
    await flush();
    expect(db.writes).toBe(0);
    expect(withMyKeys([{ id: 'r1', key: null }])).toEqual([{ id: 'r1', key: null }]);
    expect(readLiveOutbox('nora')).toHaveLength(1);
  });

  it('two refused for the same song are one line; signing out keeps it', () => {
    change(null, 'D');
    keepQueuedAsRefused('nora');
    change(null, 'E');
    keepQueuedAsRefused('nora');
    expect(readRefusedLiveOps('nora')).toMatchObject([{ kind: 'setKey', key: 'E' }]);
  });
});
