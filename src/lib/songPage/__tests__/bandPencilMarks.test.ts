/** The band's pencil (365): its own list, sent apart from mine, never lost, refused cleanly when I am no admin any more. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; song_id: string; user_id?: string; mark: Record<string, unknown>; created_at: string };
const db = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  admin: true,
  me: 'ana',
}));
const BAND = 'song_band_pencil_marks';
const MINE = 'song_personal_marks';
const rows = (t: string) => (db.tables[t] ??= []) as Row[];
const DENIED = { code: '42501', message: 'new row violates row-level security policy' };
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const eq: Record<string, unknown> = {};
    let ids: string[] | null = null;
    let doing: 'read' | 'write' | 'delete' = 'read';
    let payload: Row[] = [];
    let back = false;
    const run = async () => {
      const match = (r: Row) => Object.entries(eq).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v) && (!ids || ids.includes(r.id));
      // Row security: a member reads the band's, writes none, and a delete just touches nothing.
      const closed = table === BAND && !db.admin;
      if (doing === 'read') return { data: rows(table).filter(match).sort((a, b) => a.id.localeCompare(b.id)), error: null };
      if (doing === 'delete') {
        const gone = closed ? [] : rows(table).filter(match);
        db.tables[table] = rows(table).filter((r) => !gone.includes(r));
        return { data: back ? gone.map((r) => ({ id: r.id })) : null, error: null };
      }
      if (closed) return { data: null, error: DENIED };
      for (const p of payload) db.tables[table] = [...rows(table).filter((r) => r.id !== p.id), { ...p, created_at: new Date().toISOString() }];
      return { data: null, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => ((back = true), q),
      order: () => q,
      range: () => q,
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
import { readLiveOutbox, readRefusedLiveOps, waitingChanges } from '../../liveOutbox';
import { __resetMyMarks, bandMarkChanged, bandMarksOf, marksOf, readBandMarks, readMyMarks, sendMarks, useOnlyHere, writeMarks } from '../myMarks';
import { renderHook } from '@testing-library/react';
import type { PencilMark } from '../pencil';

const breath = { a: 'harbor lights|0|2', k: 'breath' } as PencilMark;
const circle = { a: 'harbor lights|0|1', k: 'circle' } as PencilMark;
const row = (id: string, mark: object, song_id = 's1'): Row => ({ id, song_id, mark: mark as Record<string, unknown>, created_at: '2026-12-20T20:00:00Z' });
const onlyHere = (band: boolean) => renderHook(() => useOnlyHere('s1', band)).result.current;
const online = (on: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);

beforeEach(() => {
  localStorage.clear();
  db.tables = {};
  db.admin = true;
  __resetDeviceAccount();
  __resetMyMarks();
  setDeviceAccount('ana');
  online(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  __resetMyMarks();
});

describe('the band’s pencil', () => {
  it('its own list, never in mine; what I send doesn’t say who wrote it', async () => {
    writeMarks('s1', [circle], true);
    writeMarks('s1', [breath]);
    expect(bandMarksOf('s1').map((m) => [m.k, m.band])).toEqual([['circle', true]]);
    expect(marksOf('s1').map((m) => [m.k, m.band])).toEqual([['breath', undefined]]);
    expect(waitingChanges('ana')).toBe(2);
    await sendMarks();
    expect(waitingChanges('ana')).toBe(0);
    expect(rows(BAND)).toMatchObject([{ song_id: 's1', mark: circle }]);
    expect(rows(BAND)[0]).not.toHaveProperty('user_id');
    expect(rows(BAND)[0].mark).not.toHaveProperty('band');
    expect(rows(MINE)).toMatchObject([{ user_id: 'ana', mark: breath }]);
  });

  it('with no signal it waits on the device; two admins both stay', async () => {
    online(false);
    writeMarks('s1', [circle], true);
    await sendMarks();
    expect(rows(BAND)).toEqual([]);
    expect(readLiveOutbox('ana')).toMatchObject([{ kind: 'marks', songId: 's1', band: true }]);
    db.tables[BAND] = [row('11111111-0000-4000-8000-000000000001', breath)];
    online(true);
    await sendMarks();
    await readBandMarks();
    expect(bandMarksOf('s1').map((m) => m.k).sort()).toEqual(['breath', 'circle']);
  });

  it('no longer an admin: refused and said, what was written stays on this device, what was rubbed out stays', async () => {
    db.tables[BAND] = [row('11111111-0000-4000-8000-000000000001', breath)];
    await readBandMarks();
    db.admin = false;
    writeMarks('s1', [circle], true);
    await sendMarks();
    expect(rows(BAND).map((r) => r.mark.k)).toEqual(['breath']);
    expect(readRefusedLiveOps('ana')).toMatchObject([{ kind: 'marks', band: true }]);
    expect(onlyHere(true)).toBe(1);
    expect(onlyHere(false)).toBe(0);
    // The one "rubbed out" is still the band's, and is drawn.
    await readBandMarks();
    expect(bandMarksOf('s1').map((m) => m.k).sort()).toEqual(['breath', 'circle']);
  });

  it('a delete alone that row security ignores is a refusal too, not a silent success', async () => {
    db.tables[BAND] = [row('11111111-0000-4000-8000-000000000001', breath)];
    await readBandMarks();
    db.admin = false;
    writeMarks('s1', [], true);
    await sendMarks();
    expect(readRefusedLiveOps('ana')).toMatchObject([{ kind: 'marks', band: true }]);
    await readBandMarks();
    expect(bandMarksOf('s1').map((m) => m.k)).toEqual(['breath']);
  });

  it('a mark already rubbed out by the other admin is no error', async () => {
    db.tables[BAND] = [row('11111111-0000-4000-8000-000000000001', breath)];
    await readBandMarks();
    db.tables[BAND] = [];
    writeMarks('s1', [], true);
    await sendMarks();
    expect(readRefusedLiveOps('ana')).toEqual([]);
    expect(waitingChanges('ana')).toBe(0);
  });

  it('a deletion told by realtime is read for only when it is one of mine', async () => {
    db.tables[BAND] = [row('11111111-0000-4000-8000-000000000001', breath)];
    await readBandMarks();
    await readMyMarks();
    expect(bandMarkChanged({ eventType: 'INSERT' })).toBe(true);
    expect(bandMarkChanged({ eventType: 'DELETE', old: { id: 'elsewhere' } })).toBe(false);
    expect(bandMarkChanged({ eventType: 'DELETE', old: { id: '11111111-0000-4000-8000-000000000001' } })).toBe(true);
  });
});
