// @vitest-environment jsdom
// Follow-up of 12-20 #118: a change kept on this device, then a newer one of the same gig saved
// with signal: the newer one was sent at once and the older landed on top of it at the next sync.
// The same inside the queue, when the older one failed and waited for its retry. In order now.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: [] as Array<{ name: string; args: any }>,
  /** What the server says instead of doing it (once each); `lostAfter`: saved, but the reply is lost. */
  answers: [] as Array<{ data?: unknown; error?: unknown; status?: number; lostAfter?: boolean }>,
  db: { fee: 1000 as number | null, payment_status: 'pending', internal_notes: '', members: {} as Record<string, number>, saved: new Set<string>() },
  updateEvent: vi.fn(),
  syncTasks: vi.fn(),
  replayExtras: vi.fn(),
}));

vi.mock('@/lib/offline/eventExtras', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/eventExtras')>()),
  replayEventExtras: (...a: unknown[]) => mocks.replayExtras(...a),
}));

vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => {
      const q: any = new Proxy({}, { get: (_t, p) => (p === 'then' ? (r: any) => Promise.resolve({ data: [], error: null }).then(r) : () => q) });
      return q;
    },
    rpc: async (name: string, args: unknown) => {
      mocks.rpc.push({ name, args });
      if (name !== 'bw_save_event_fees') return { data: 1, error: null };
      const a = args as any;
      const said = mocks.answers.shift();
      const { db } = mocks;
      const run = () => {
        if (db.saved.has(a.p_request)) return 2;
        const { expected_fee, members, ...values } = a.p_save;
        if (expected_fee !== undefined && (db.fee ?? 0) !== (expected_fee ?? 0)) return 0;
        if (members.some((m: any) => !(m.user_id in db.members) || db.members[m.user_id] !== m.expected)) return 0;
        Object.assign(db, values);
        members.forEach((m: any) => { if (m.user_id in db.members) db.members[m.user_id] = m.fee; });
        db.saved.add(a.p_request);
        return 1;
      };
      if (said?.lostAfter) {
        run();
        return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
      }
      return said ?? { data: run(), error: null, status: 200 };
    },
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: vi.fn(),
  updateEvent: (...a: unknown[]) => mocks.updateEvent(...a),
  deleteEvent: vi.fn(),
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
}));
// The fields are compared in eventRowSave.test.ts: here, only what is sent and in which order.
vi.mock('@/lib/services/eventRowSave', () => ({
  rowClashes: async () => [],
  saveEventRow: async (id: string, edit: { updates: Record<string, unknown> }) => {
    const { _isPendingSync, ...fields } = edit.updates;
    const { error } = await mocks.updateEvent(id, fields);
    return error ? { kind: 'error', error } : { kind: 'saved', row: fields };
  },
}));
vi.mock('@/lib/services/songs', () => ({ createSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), updateSetlist: vi.fn() }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => crypto.randomUUID() }));
vi.mock('@/lib/services/eventTasks', () => ({ syncEventTasks: (...a: unknown[]) => mocks.syncTasks(...a), withTaskClientIds: (d: unknown) => d }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));
vi.mock('@/lib/services/notifications', () => ({ notifyEventMembersCreated: vi.fn(), notifyEventMembersRemoved: vi.fn() }));

let q: typeof import('@/lib/offline/syncQueue');
let edits: typeof import('@/lib/services/eventEdits');
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  mocks.rpc.length = 0;
  mocks.answers.length = 0;
  Object.assign(mocks.db, { fee: 1000, payment_status: 'pending', internal_notes: '', members: { marta: 300, leo: 200 }, saved: new Set() });
  mocks.replayExtras.mockReset();
  mocks.replayExtras.mockResolvedValue([]);
  mocks.updateEvent.mockReset();
  mocks.updateEvent.mockResolvedValue({ data: {}, error: null });
  mocks.syncTasks.mockReset();
  mocks.syncTasks.mockResolvedValue({ error: null });
  edits = await import('@/lib/services/eventEdits');
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('u1');
});


const queued = async () => (await q.getPendingMutations()).map((m) => m.payload);
const titles = () => mocks.updateEvent.mock.calls.map((c) => (c[1] as { title?: string }).title);
const older = (over: Record<string, unknown> = {}) => q.enqueueMutation('update_event', { eventId: 'e1', updates: { title: 'Older', _isPendingSync: true }, ...over });

describe('a later save of the same gig goes behind the one still waiting', () => {
  it('a card: the newer title is the one that stays', async () => {
    await older();
    const res = await edits.saveEventFields('e1', { updates: { title: 'Newer' }, opened: { title: 'Older' } }, 'Older');
    expect(res).toEqual({ error: null, offline: true, online: true });
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    await q.processSyncQueue();
    expect(titles()).toEqual(['Older', 'Newer']);
    expect(await queued()).toEqual([]);
  });

  it('another gig’s change, or only a setlist waiting, holds nothing back', async () => {
    await older({ eventId: 'e2' });
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: {}, extrasOnly: true, extras: { setlist: { bandId: 'b1', name: 'Set', songs: [] } } });
    expect(await edits.saveEventFields('e1', { updates: { title: 'Newer' }, opened: { title: 'Older' } }, 'x')).toMatchObject({ error: null, written: { title: 'Newer' } });
    expect(titles()).toEqual(['Newer']);
  });

  it('a gig made offline and not sent yet: the change waits with it', async () => {
    const id = await q.enqueueMutation('create_event', { eventData: { id: 'offline_ev_1', title: 'New gig' }, memberIds: [] }, 'offline_ev_1');
    expect(await edits.saveEventFields(id, { updates: { title: 'Newer' }, opened: { title: 'Older' } }, 'x')).toMatchObject({ offline: true });
    expect(mocks.updateEvent).not.toHaveBeenCalled();
  });

  it('the musicians’ fees alone, waiting: the Edit page’s save goes behind them (review 2)', async () => {
    await older({ updates: { _isPendingSync: true }, feeSave: { requestId: '11111111-1111-4111-8111-111111111112', members: [{ user_id: 'leo', expected: 200, fee: 250 }] } });
    expect(await q.eventChangeWaiting('e1', ['row', 'lineup', 'tasks', 'fees'])).toBe(true);
    expect(await q.eventChangeWaiting('e1', ['row', 'lineup', 'tasks'])).toBe(false);
  });

  it('a gig made offline and sent while its form was open: the save finds the real gig (review 2)', async () => {
    const { createEvent } = await import('@/lib/services/events');
    vi.mocked(createEvent).mockResolvedValue({ data: { id: 'real-1' }, error: null } as never);
    await q.enqueueMutation('create_event', { eventData: { id: 'offline_ev_1', title: 'New gig' }, memberIds: [] }, 'offline_ev_1');
    await q.processSyncQueue();
    expect(await queued()).toEqual([]);
    expect(await edits.saveEventFields('offline_ev_1', { updates: { title: 'Newer' }, opened: { title: 'Older' } }, 'New gig')).toMatchObject({ error: null, offline: true });
    // Kept with the real id: the app may close before it is sent (review 3).
    expect((await queued()).map((p) => p.eventId)).toEqual(['real-1']);
    expect(await edits.saveEventFees('offline_ev_1', { fee: 1200 }, 'New gig', { expectedFee: 1000, members: [] })).toMatchObject({ error: null, offline: true });
    expect((await q.waitingFees('offline_ev_1'))?.gig).toBe(1200);
    await q.processSyncQueue();
    expect(mocks.updateEvent.mock.calls.map((c) => c[0])).toEqual(['real-1']);
    expect(mocks.rpc.filter((r) => r.name === 'bw_save_event_fees').map((r) => r.args.p_event_id ?? r.args.p_event)).toEqual(['real-1']);
    expect(await queued()).toEqual([]);
  });

  it('the to-dos behind earlier to-dos', async () => {
    await older({ updates: {}, extrasOnly: true, extras: { tasks: { drafts: [{ title: 'Pack the van' }], originalIds: [], eventDate: null } } });
    expect(await edits.saveTasksEdit('e1', [], null, ['t1'], 'x')).toMatchObject({ offline: true, online: true });
    expect(mocks.syncTasks).not.toHaveBeenCalled();
  });

  it('a rehearsal’s lineup behind an earlier lineup', async () => {
    await older({ updates: {}, extrasOnly: true, extras: { lineup: [{ user_id: 'marta', fee: 0 }], lineupBase: ['marta', 'leo'] } });
    const ctx = { eventId: 'e1', bandId: 'b1', eventType: 'rehearsal', title: 'Rehearsal', date: '2027-01-08', time: '19:00', actorId: 'u1', actorName: 'Sam', loadedIds: ['marta'] };
    expect(await edits.saveLineupEdit(ctx, [{ user_id: 'marta' }, { user_id: 'leo' }], null)).toMatchObject({ offline: true, online: true, added: [], removed: [] });
    expect(mocks.rpc).toEqual([]);
  });
});

describe('in the queue', () => {
  it('an older change that failed is not overtaken: the newer waits for its retry', async () => {
    await older();
    await older({ updates: { title: 'Newer', _isPendingSync: true } });
    mocks.updateEvent.mockResolvedValueOnce({ data: null, error: Object.assign(new Error('not now'), { code: 'P0001' }) });
    await q.processSyncQueue();
    expect(titles()).toEqual(['Older']);
    // Still in its pause: neither goes.
    await q.processSyncQueue();
    expect(titles()).toEqual(['Older']);
    await q.processSyncQueue(undefined, { force: true });
    expect(titles()).toEqual(['Older', 'Older', 'Newer']);
    expect(await queued()).toEqual([]);
  });

  it('the fees of the Edit page go in with the rest, first; refused, the rest is saved', async () => {
    const feeSave = { requestId: '11111111-1111-4111-8111-111111111111', expectedFee: 900, members: [] };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { title: 'Newer', _isPendingSync: true } }, undefined, {
      first: { type: 'update_event', payload: { eventId: 'e1', updates: { fee: 1200, _isPendingSync: true }, feeSave } },
    });
    expect((await queued()).map((p) => Object.keys(p.updates)[0])).toEqual(['fee', 'title']);
    const res = await q.processSyncQueue();
    expect(mocks.db.fee).toBe(1000);
    expect(titles()).toEqual(['Newer']);
    expect(res.droppedMutations.map((d) => [d.changed, d.kept])).toEqual([['fee', true]]);
    expect(await queued()).toEqual([]);
  });
});
