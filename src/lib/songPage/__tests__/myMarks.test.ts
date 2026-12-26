/** My pencil's marks: on the device first, sent by id, nothing lost with no signal or on two devices. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; song_id: string; user_id: string; mark: Record<string, unknown>; created_at: string };
const db = vi.hoisted(() => ({
  rows: [] as unknown[],
  /** What the next requests answer instead of doing it. */
  fail: null as null | ((what: 'read' | 'write' | 'delete', rows: { id: string }[]) => unknown),
  wait: null as null | Promise<void>,
  asked: [] as string[],
  me: 'ana',
}));
const rows = () => db.rows as Row[];
vi.mock('@/lib/supabase', () => {
  const from = () => {
    const eq: Record<string, unknown> = {};
    let ids: string[] | null = null;
    let doing: 'read' | 'write' | 'delete' = 'read';
    let payload: Row[] = [];
    let range: [number, number] = [0, 999];
    const run = async () => {
      db.asked.push(doing);
      const before = structuredClone(rows());
      if (db.wait) await db.wait;
      const error = db.fail?.(doing, doing === 'delete' ? ids!.map((id) => ({ id })) : payload) ?? null;
      if (error) return { data: null, error };
      if (doing === 'read') return { data: before.filter((r) => r.user_id === eq.user_id).sort((a, b) => a.id.localeCompare(b.id)).slice(range[0], range[1] + 1), error: null };
      if (doing === 'delete') db.rows = rows().filter((r) => !(r.user_id === eq.user_id && ids!.includes(r.id)));
      else for (const p of payload) db.rows = [...rows().filter((r) => r.id !== p.id), { ...p, created_at: rows().find((r) => r.id === p.id)?.created_at ?? new Date().toISOString() }];
      return { data: null, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      range: (a: number, b: number) => ((range = [a, b]), q),
      eq: (k: string, v: unknown) => ((eq[k] = v), q),
      in: (_: string, v: string[]) => ((ids = v), q),
      delete: () => ((doing = 'delete'), q),
      upsert: (p: Row[]) => ((doing = 'write'), (payload = p), q),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no),
    };
    return q;
  };
  return { supabase: { from }, isDemoMode: false, getSessionOfflineSafe: async () => ({ session: { user: { id: db.me } } }) };
});
vi.mock('@/lib/sessionUser', async (orig) => ({ ...(await orig<object>()), sessionUserId: async () => db.me }));

import { __resetDeviceAccount, setDeviceAccount } from '../../deviceAccount';
import { flushLiveOutbox, readLiveOutbox, readRefusedLiveOps, waitingChanges } from '../../liveOutbox';
import { liveOutboxApi } from '../../services/liveOutboxApi';
import { __resetMyMarks, marksOf, readMyMarks, sendAgain, sendMarks, useOnlyHere, writeMarks } from '../myMarks';
import { renderHook } from '@testing-library/react';
import type { PencilMark } from '../pencil';

const breath = { a: 'harbor lights|0|2', k: 'breath' } as PencilMark;
const circle = { a: 'harbor lights|0|1', k: 'circle' } as PencilMark;
const row = (id: string, mark: object, at = '2026-12-20T20:00:00Z', user_id = 'ana', song_id = 's1'): Row => ({ id, song_id, user_id, mark: mark as Record<string, unknown>, created_at: at });
const online = (on: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);
const noSignal = { message: 'TypeError: Failed to fetch' };
const onlyHere = (id: string) => renderHook(() => useOnlyHere(id)).result.current;
const kinds = () => marksOf('s1').map((m) => m.k);

beforeEach(() => {
  localStorage.clear();
  db.rows = [];
  db.fail = null;
  db.wait = null;
  db.asked.length = 0;
  db.me = 'ana';
  __resetDeviceAccount();
  __resetMyMarks();
  setDeviceAccount('ana');
  online(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  __resetMyMarks();
});

describe('my marks on a song', () => {
  it('written: there at once, sent, still there when read again; rubbed out: gone from the server too', async () => {
    const [one] = writeMarks('s1', [breath]) as { id: string }[];
    expect(kinds()).toEqual(['breath']);
    expect(waitingChanges('ana')).toBe(1);
    await sendMarks();
    expect(waitingChanges('ana')).toBe(0);
    expect(rows()).toMatchObject([{ id: one.id, song_id: 's1', user_id: 'ana', mark: breath }]);
    expect(kinds()).toEqual(['breath']);
    await readMyMarks();
    writeMarks('s1', [...marksOf('s1'), circle]);
    await sendMarks();
    expect(kinds()).toEqual(['breath', 'circle']);
    writeMarks('s1', marksOf('s1').filter((m) => m.k !== 'breath'));
    await sendMarks();
    expect(rows().map((r) => r.mark.k)).toEqual(['circle']);
  });

  it('nothing changed: nothing waits', async () => {
    db.rows = [row('m1', { k: 'breath', a: breath.a })];
    await readMyMarks();
    writeMarks('s1', marksOf('s1').map((m) => ({ ...m })));
    expect(waitingChanges('ana')).toBe(0);
  });

  it('no signal: one change a song however many marks; the app closed and opened; then all of it is sent', async () => {
    db.rows = [row('m1', circle)];
    await readMyMarks();
    online(false);
    writeMarks('s1', [...marksOf('s1'), breath]);
    writeMarks('s1', marksOf('s1').filter((m) => m.id !== 'm1'));
    writeMarks('s2', [breath]);
    expect(waitingChanges('ana')).toBe(2);
    // Opened again: only what the device keeps.
    __resetMyMarks();
    setDeviceAccount(null);
    setDeviceAccount('ana');
    expect(kinds()).toEqual(['breath']);
    db.fail = () => noSignal;
    await readMyMarks();
    expect(kinds()).toEqual(['breath']);
    db.fail = null;
    online(true);
    await sendMarks();
    expect(waitingChanges('ana')).toBe(0);
    expect(rows().map((r) => `${r.song_id} ${r.mark.k}`).sort()).toEqual(['s1 breath', 's2 breath']);
  });

  it('two devices with no signal each keep what they wrote', async () => {
    db.rows = [row('m1', circle)];
    await readMyMarks();
    writeMarks('s1', [...marksOf('s1'), breath]);
    // The other phone meanwhile: its own mark, and the one both had rubbed out.
    db.rows = [row('m2', { a: 'x|0|0', k: 'stop' }, '2026-12-20T21:00:00Z')];
    await sendMarks();
    await readMyMarks();
    expect(kinds().sort()).toEqual(['breath', 'stop']);
  });

  it('a read asked before a save doesn’t take the mark away', async () => {
    let go!: () => void;
    db.wait = new Promise((r) => (go = r));
    const read = readMyMarks();
    await vi.waitFor(() => expect(db.asked).toContain('read'));
    db.wait = null;
    writeMarks('s1', [breath]);
    await sendMarks();
    go();
    await read;
    expect(kinds()).toEqual(['breath']);
  });

  it('drawn while the last ones are being sent: it goes too', async () => {
    let go!: () => void;
    writeMarks('s1', [breath]);
    db.wait = new Promise((r) => (go = r));
    const sending = flushLiveOutbox('ana', liveOutboxApi);
    await vi.waitFor(() => expect(db.asked).toContain('write'));
    writeMarks('s1', [...marksOf('s1'), circle]);
    db.wait = null;
    go();
    await sending;
    expect(waitingChanges('ana')).toBe(0);
    expect(rows().map((r) => r.mark.k).sort()).toEqual(['breath', 'circle']);
    expect(kinds().sort()).toEqual(['breath', 'circle']);
  });

  it('one the server can’t take doesn’t stop the others, stays on the page and is said, and is not asked again and again', async () => {
    const [a] = writeMarks('s1', [{ ...breath, t: 'bad' }, circle]) as { id: string }[];
    db.fail = (what, list) => (what === 'write' && list.some((r) => r.id === a.id) ? { code: '23514', message: 'too_many_marks' } : null);
    await sendMarks();
    expect(rows().map((r) => r.mark.k)).toEqual(['circle']);
    expect(waitingChanges('ana')).toBe(0);
    // Nothing drawn goes because the server said no, nor when it is read again, nor when the app is.
    expect(kinds().sort()).toEqual(['breath', 'circle']);
    expect(onlyHere('s1')).toBe(1);
    await readMyMarks();
    __resetMyMarks();
    setDeviceAccount(null);
    setDeviceAccount('ana');
    await readMyMarks();
    expect(kinds().sort()).toEqual(['breath', 'circle']);
    db.fail = (what) => (what === 'write' ? { code: '42501', message: 'not allowed' } : null);
    writeMarks('s2', [breath]);
    await sendMarks();
    expect(readLiveOutbox('ana')).toEqual([]);
    expect(readRefusedLiveOps('ana')).toHaveLength(2);
    // Another one refused on the same song: still one line in that list.
    writeMarks('s2', [...marksOf('s2'), circle]);
    await sendMarks();
    expect(readRefusedLiveOps('ana')).toHaveLength(2);
    expect(onlyHere('s2')).toBe(2);
    // Asked again by hand, taken this time: nothing is only here any more.
    db.fail = null;
    sendAgain('s2');
    await vi.waitFor(() => expect(rows().filter((r) => r.song_id === 's2')).toHaveLength(2));
    expect(onlyHere('s2')).toBe(0);
    // Rubbed out: gone from that list too.
    writeMarks('s1', marksOf('s1').filter((m) => m.k !== 'breath'));
    await sendMarks();
    expect(kinds()).toEqual(['circle']);
    expect(readRefusedLiveOps('ana')).toEqual([]);
  });

  it('somebody else signs in: none of mine, and mine never go as theirs', async () => {
    writeMarks('s1', [breath]);
    setDeviceAccount('ben');
    db.me = 'ben';
    expect(marksOf('s1')).toEqual([]);
    await flushLiveOutbox('ana', liveOutboxApi);
    expect(rows()).toEqual([]);
    setDeviceAccount('ana');
    expect(kinds()).toEqual(['breath']);
  });

  it('a full device: said, and not shown as written', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(writeMarks('s1', [breath])).toBe(false);
    expect(marksOf('s1')).toEqual([]);
  });

  it('a thousand and more marks are all read', async () => {
    db.rows = Array.from({ length: 1203 }, (_, i) => row(`m${String(i).padStart(4, '0')}`, breath, '2026-12-20T20:00:00Z', 'ana', `s${i % 7}`));
    await readMyMarks();
    expect(Array.from({ length: 7 }, (_, i) => marksOf(`s${i}`).length).reduce((a, b) => a + b)).toBe(1203);
  });
});
