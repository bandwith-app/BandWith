/** The band's pencil (365): its own list, sent apart from mine, never lost, refused cleanly when I am no admin any more. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; song_id: string; user_id?: string; mark: Record<string, unknown>; created_at: string };
const db = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  admin: true,
  me: 'ana',
  /** The table isn't there yet (365 not applied). */
  missing: false,
  /** A read waits for this. */
  hold: null as null | Promise<void>,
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
      if (table === BAND && db.missing) return { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } };
      if (doing === 'read') {
        const data = rows(table).filter(match).sort((a, b) => a.id.localeCompare(b.id));
        await db.hold;
        return { data, error: null };
      }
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
import { queueLiveOp, readLiveOutbox, readRefusedLiveOps, waitingChanges } from '../../liveOutbox';
import { clearOfflineCache } from '../../offline/storage';
import { __resetMyMarks, bandMarkChanged, bandMarksOf, dropUnsent, marksOf, readBandMarks, readMyMarks, sendMarks, useOnlyHere, writeMarks } from '../myMarks';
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
  db.missing = false;
  db.hold = null;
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

describe('the band’s pencil and everything else on the device', () => {
  const at = (key: string) => localStorage.getItem(key) ?? '';
  it('waits where a page of the version before never looks, and survives that page writing its own queue', () => {
    online(false);
    writeMarks('s1', [circle], true);
    writeMarks('s1', [breath]);
    // All that page reads: its own key. It would send a band mark there as the person's own.
    expect(at('bw:live_outbox:ana')).not.toContain('circle');
    localStorage.setItem('bw:live_outbox:ana', '[]');
    expect(readLiveOutbox('ana')).toMatchObject([{ kind: 'marks', band: true }]);
  });
  it('refused, it is kept apart too: that page’s Try again would make it private', async () => {
    db.admin = false;
    writeMarks('s1', [circle], true);
    await sendMarks();
    expect(at('bw:live_refused:ana')).not.toContain('circle');
    expect(readRefusedLiveOps('ana')).toMatchObject([{ kind: 'marks', band: true }]);
    expect(bandMarksOf('s1')).toMatchObject([{ unsent: true }]);
    dropUnsent('s1');
    expect(bandMarksOf('s1')).toEqual([]);
  });
  it('its waiting changes are where a page of the version before keeps them at every wipe, and an account deleted takes them', async () => {
    const id = '0a000000-0000-4000-8000-00000000000a';
    online(false);
    setDeviceAccount(id);
    writeMarks('s1', [circle], true);
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) => (localStorage.getItem(k) ?? '').includes('circle'));
    expect(keys).toHaveLength(1);
    // That page's rules (2.1.0): what a sign-out keeps by prefix; its own queues only as `<prefix><account>`.
    expect(['bw:live_refused:', 'bw:rehearsal_notes_rejected:', 'bw:chat_outbox:', 'bw:quote-hold:', 'bw:untold_answers:'].some((p) => keys[0].startsWith(p))).toBe(true);
    // Never one it reads as a list of its own.
    expect([`bw:live_refused:${id}`, `bw:live_refused:actions:${id}`, `bw:live_refused:queue:${id}`]).not.toContain(keys[0]);
    expect(keys[0].endsWith(`:${id}`)).toBe(true);
    await clearOfflineCache('bw:', { keepPendingWrites: true });
    expect(readLiveOutbox(id)).toHaveLength(1);
  });
  it('before the database has the table (365) it waits, never refused, and holds nothing else back', async () => {
    db.missing = true;
    online(false);
    writeMarks('s1', [circle], true);
    writeMarks('s2', [circle], true);
    writeMarks('s1', [breath]);
    online(true);
    await sendMarks();
    expect(rows(MINE)).toHaveLength(1);
    expect(readRefusedLiveOps('ana')).toEqual([]);
    expect(readLiveOutbox('ana')).toHaveLength(2);
    expect(readLiveOutbox('ana').some((o) => o.failedTries)).toBe(false);
    // Queued after them, it goes too.
    queueLiveOp('ana', { kind: 'marks', songId: 's3', set: { x: breath } });
    await sendMarks();
    expect(rows(MINE)).toHaveLength(2);
    db.missing = false;
    await sendMarks();
    expect(rows(BAND)).toHaveLength(2);
    expect(waitingChanges('ana')).toBe(0);
  });
  it('a change told while they are being read is read again', async () => {
    let go!: () => void;
    db.hold = new Promise<void>((r) => (go = r));
    const first = readBandMarks();
    await new Promise((r) => setTimeout(r, 0));
    db.tables[BAND] = [row('11111111-0000-4000-8000-000000000001', breath)];
    // Realtime.
    const second = readBandMarks();
    db.hold = null;
    go();
    await Promise.all([first, second]);
    expect(bandMarksOf('s1').map((m) => m.k)).toEqual(['breath']);
  });
});
