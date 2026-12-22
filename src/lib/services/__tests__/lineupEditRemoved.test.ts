/**
 * Second audit E2: who the Lineup sheet takes off hears it also when the answer to that step is lost, or
 * the step after it fails. Tried again, they were no longer on the lineup, so nobody told them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = { user_id: string; status: string; role: string | null };
const db = vi.hoisted(() => ({ rows: [] as Row[], loseDelete: false, refuseDelete: false, readsDown: false, refuseAdd: false, said: 'Failed to fetch' }));
const LOST = { get message() { return `TypeError: ${db.said}`; }, code: '' };

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: async () => (db.readsDown ? { data: null, error: LOST } : { data: db.rows.map((r) => ({ ...r })), error: null }),
      }),
      delete: () => ({
        eq: () => ({
          in: async (_c: string, ids: string[]) => {
            if (db.refuseDelete) return { error: { message: 'denied', code: '42501' } };
            db.rows = db.rows.filter((r) => !ids.includes(r.user_id));
            return { error: db.loseDelete ? LOST : null };
          },
        }),
      }),
    }),
    rpc: async () => ({ data: 1, error: null }),
  },
}));
vi.mock('../events', () => ({ updateEvent: vi.fn(async () => ({ data: {}, error: null })) }));
vi.mock('../eventMemberMoney', async (orig) => ({
  ...(await orig<typeof import('../eventMemberMoney')>()),
  saveEventLineup: async (_id: string, rows: Row[]) => {
    if (db.refuseAdd) return { error: new Error('denied') };
    for (const r of rows) if (!db.rows.some((x) => x.user_id === r.user_id)) db.rows.push({ user_id: r.user_id, status: r.status ?? 'pending', role: r.role ?? null });
    return { error: null };
  },
  getEventMemberMoney: async () => ({ data: [], error: null }),
}));
const invited = vi.fn(async (..._a: unknown[]) => undefined);
const removedNotice = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../notifications', () => ({
  notifyEventMembersCreated: (...a: unknown[]) => invited(...a),
  notifyEventMembersRemoved: (...a: unknown[]) => removedNotice(...a),
}));
const enqueue = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('@/lib/offline/syncQueue', () => ({
  enqueueMutation: (...a: unknown[]) => enqueue(...a),
  waitingFees: async () => null,
  eventChangeWaiting: async () => false,
  isOfflineEventId: () => false,
  rereadSyncQueue: vi.fn(),
}));
vi.mock('@/lib/offline/syncNow', () => ({ requestSync: vi.fn() }));
vi.mock('@/lib/eventInvites', async (orig) => ({
  ...(await orig<typeof import('@/lib/eventInvites')>()),
  sendOrKeepInvites: async (_e: string, ids: string[], send: (ids: string[]) => Promise<unknown>) => { await send(ids); return true; },
}));

import { saveLineupEdit, type LineupEditContext } from '../eventEdits';
import { newLineupLeaving } from '../editPageSave';

const LEO = { user_id: 'leo', status: 'confirmed', role: 'Bass' };
const sheet = (): LineupEditContext => ({
  eventId: 'e1', bandId: 'b1', eventType: 'wedding', title: 'Wedding', date: '2027-01-23', time: '20:00',
  actorId: 'admin', actorName: 'Ada Admin', loadedIds: ['admin', 'leo'], fees: { members: [], symbol: '$' }, leaving: newLineupLeaving(),
});
const wanted = [{ user_id: 'admin', fee: 300 }, { user_id: 'sam', role: 'Sax', fee: 250, status: 'pending' as const }];
/** Who was told they are off, once per notice id (the database keeps one per person and id). */
const told = () => [...new Set(removedNotice.mock.calls.flatMap((c) => (c[7] as string[]).map((id) => `${id}:${c[8]}`)))];

beforeEach(() => {
  Object.assign(db, { rows: [{ user_id: 'admin', status: 'confirmed', role: 'Guitar' }, { ...LEO }], loseDelete: false, refuseDelete: false, readsDown: false, refuseAdd: false, said: 'Failed to fetch' });
  [invited, removedNotice, enqueue].forEach((m) => m.mockClear());
});

describe('who the Lineup sheet takes off is told', () => {
  it('adding someone fails after they left: told now, and once when it is saved again', async () => {
    const ctx = sheet();
    db.refuseAdd = true;
    expect((await saveLineupEdit(ctx, wanted, null)).error).toBeTruthy();
    expect(told()).toEqual([`leo:${ctx.leaving!.noticeId}`]);
    db.refuseAdd = false;
    expect((await saveLineupEdit(ctx, wanted, null)).error).toBeNull();
    expect(told()).toHaveLength(1);
    expect(invited.mock.calls.map((c) => c[8])).toEqual([['sam']]);
  });

  it('the answer to their removal is lost: looked at again, and told', async () => {
    const ctx = sheet();
    db.loseDelete = true;
    expect((await saveLineupEdit(ctx, wanted, null)).error).toBeTruthy();
    expect(told()).toEqual([`leo:${ctx.leaving!.noticeId}`]);
  });

  it.each(['Failed to fetch', 'La connessione di rete è stata persa.'])('and nothing can be read either (%s): the queue tells them, under the same notice id, and the next save too', async (said) => {
    db.said = said;
    const ctx = sheet();
    db.loseDelete = true;
    const lineup = db.rows;
    // The connection goes with the delete.
    Object.defineProperty(db, 'rows', { configurable: true, enumerable: true, get: () => lineup.filter((r) => r.user_id !== 'leo' || !db.readsDown), set: () => { db.readsDown = true; } });
    expect((await saveLineupEdit(ctx, wanted, null)).error).toBeTruthy();
    expect(told()).toEqual([]);
    expect(enqueue).toHaveBeenCalledWith('update_event', expect.objectContaining({ eventId: 'e1', extrasOnly: true, extras: { removal: expect.objectContaining({ ids: ['leo'], noticeId: ctx.leaving!.noticeId }) } }));
    Object.defineProperty(db, 'rows', { configurable: true, enumerable: true, writable: true, value: lineup.filter((r) => r.user_id !== 'leo') });
    db.loseDelete = db.readsDown = false;
    expect((await saveLineupEdit(ctx, wanted, null)).error).toBeNull();
    expect(told()).toEqual([`leo:${ctx.leaving!.noticeId}`]);
  });

  it('refused by the server: they are still on it, and hear nothing', async () => {
    db.refuseDelete = true;
    expect((await saveLineupEdit(sheet(), wanted, null)).error).toBeTruthy();
    expect(removedNotice).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('ticked again after the failed save: they are put back, and invited', async () => {
    const ctx = sheet();
    db.refuseAdd = true;
    await saveLineupEdit(ctx, wanted, null);
    db.refuseAdd = false;
    expect((await saveLineupEdit(ctx, [...wanted, { user_id: 'leo', role: 'Bass', fee: 200, status: 'pending' }], null)).error).toBeNull();
    expect(db.rows.map((r) => r.user_id)).toEqual(['admin', 'sam', 'leo']);
    expect(invited.mock.calls.flatMap((c) => c[8])).toEqual(['sam', 'leo']);
  });

  it('who had declined, and the admin who edits, hear nothing', async () => {
    db.rows[1].status = 'declined';
    expect((await saveLineupEdit(sheet(), [], null)).error).toBeNull();
    expect(removedNotice).not.toHaveBeenCalled();
  });
});
