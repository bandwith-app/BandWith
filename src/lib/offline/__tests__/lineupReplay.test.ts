// @vitest-environment jsdom
// Codex review 12-13 A3: an offline lineup / fee edit replayed the whole
// lineup it was made on. Every fee edit sent role: null for everyone (the
// fee sheet queues no role), and a member another admin added meanwhile was
// removed. The replay must apply only the change that was made.
import { describe, it, expect, beforeEach, vi } from 'vitest';

type Call = { table: string; chain: { m: string; a: unknown[] }[] };
const mocks = vi.hoisted(() => ({
  calls: [] as Call[],
  rpc: [] as Array<{ name: string; args: any }>,
  server: [] as Array<{ user_id: string; status: string; role: string | null }>,
}));

const query = (table: string) => {
  const call: Call = { table, chain: [] };
  const done = () => {
    mocks.calls.push(call);
    if (table === 'event_members' && call.chain.some((x) => x.m === 'select')) return { data: mocks.server, error: null };
    // A delete takes them off the server's lineup (a later read no longer has them).
    if (table === 'event_members' && call.chain.some((x) => x.m === 'delete')) {
      const ids = (call.chain.find((x) => x.m === 'in')?.a[1] ?? []) as string[];
      mocks.server = mocks.server.filter((r) => !ids.includes(r.user_id));
    }
    return { data: null, error: null };
  };
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (res: (v: unknown) => void, rej: (e: unknown) => void) => Promise.resolve().then(done).then(res, rej);
      if (prop === 'maybeSingle' || prop === 'single') return async () => done();
      return (...a: unknown[]) => {
        call.chain.push({ m: String(prop), a });
        return q;
      };
    },
  });
  return q;
};

vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (t: string) => query(t),
    rpc: async (name: string, args: unknown) => {
      mocks.rpc.push({ name, args });
      return { data: 1, error: null };
    },
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: vi.fn(),
  updateEvent: vi.fn(async () => ({ data: {}, error: null })),
  deleteEvent: vi.fn(),
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
}));
vi.mock('@/lib/services/songs', () => ({ createSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), updateSetlist: vi.fn() }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => 'id-1' }));
vi.mock('@/lib/services/eventTasks', () => ({ syncEventTasks: vi.fn(async () => ({ error: null })), withTaskClientIds: (d: unknown) => d }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));
vi.mock('@/lib/services/notifications', () => ({ notifyEventMembersCreated: vi.fn(), notifyEventMembersRemoved: vi.fn() }));

const has = (c: Call, m: string) => c.chain.some((x) => x.m === m);
const deletes = () => mocks.calls.filter((c) => c.table === 'event_members' && has(c, 'delete'));
const deletedIds = () => deletes().flatMap((c) => (c.chain.find((x) => x.m === 'in')!.a[1] as string[]));
const sentRows = () => mocks.rpc[mocks.rpc.length - 1]?.args.p_rows as Array<{ user_id: string; role: string | null; fee: number; status: string }>;

let q: typeof import('@/lib/offline/syncQueue');
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  mocks.calls.length = 0;
  mocks.rpc.length = 0;
  // Alice (u1, singer) and u2 (bass) were on the gig; while Alice was
  // offline another admin added a drummer.
  mocks.server = [
    { user_id: 'u1', status: 'confirmed', role: 'Vocals' },
    { user_id: 'u2', status: 'confirmed', role: 'Bass' },
    { user_id: 'drummer', status: 'pending', role: 'Drums' },
  ];
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('u1');
});

// Exactly what the fee sheet queues: same people, new fees, no role.
const feeEdit = [{ user_id: 'u1', fee: 150, status: 'pending' }, { user_id: 'u2', fee: 250, status: 'pending' }];

describe('offline lineup / fee edit replay', () => {
  it('a fee edit keeps every role and never removes the member added meanwhile', async () => {
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 400 }, extras: { lineup: feeEdit, lineupBase: ['u1', 'u2'] } });
    const res = await q.processSyncQueue();
    expect(res.synced).toBe(1);
    expect(deletes()).toHaveLength(0);
    expect(sentRows()).toEqual([
      { user_id: 'u1', role: 'Vocals', fee: 150, status: 'confirmed' },
      { user_id: 'u2', role: 'Bass', fee: 250, status: 'confirmed' },
    ]);
  });

  it('a member taken off offline is removed, and only that one', async () => {
    await q.enqueueMutation('update_event', {
      eventId: 'e1',
      updates: { title: 'Wedding' },
      extras: { lineup: [{ user_id: 'u1', role: 'Vocals', fee: 150, status: 'pending' }], lineupBase: ['u1', 'u2'] },
    });
    await q.processSyncQueue();
    expect(deletedIds()).toEqual(['u2']);
  });

  // Final audit #14: a new date and the drummer taken off in one edit. The update first asked the
  // whole lineup again (258's trigger), the drummer included, then removed them: an invitation and
  // a removal notice. Who was taken off leaves before the date is saved.
  it('a member taken off with a new date leaves before the date is saved', async () => {
    const events = await import('@/lib/services/events');
    vi.mocked(events.updateEvent).mockImplementation(async () => {
      mocks.calls.push({ table: 'events', chain: [{ m: 'update', a: [] }] });
      return { data: {}, error: null } as never;
    });
    await q.enqueueMutation('update_event', {
      eventId: 'e1',
      updates: { event_date: '2026-12-20' },
      extras: { lineup: [{ user_id: 'u1', role: 'Vocals', fee: 150, status: 'pending' }, { user_id: 'u2', role: 'Bass', fee: 250, status: 'pending' }], lineupBase: ['u1', 'u2', 'drummer'] },
    });
    const res = await q.processSyncQueue();
    expect(res.synced).toBe(1);
    const order = mocks.calls.map((c) => (c.table === 'events' ? 'update' : has(c, 'delete') ? 'delete' : null)).filter(Boolean);
    expect(order[0]).toBe('delete');
    expect(order).toContain('update');
    expect(deletedIds()).toEqual(['drummer']);
  });

  it('someone another admin removed meanwhile is not put back by a fee edit', async () => {
    mocks.server = mocks.server.filter((r) => r.user_id !== 'u2');
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 400 }, extras: { lineup: feeEdit, lineupBase: ['u1', 'u2'] } });
    await q.processSyncQueue();
    expect(sentRows().map((r) => r.user_id)).toEqual(['u1']);
  });

  it('someone added offline is added with the status queued for them', async () => {
    await q.enqueueMutation('update_event', {
      eventId: 'e1',
      updates: { title: 'Wedding' },
      extras: { lineup: [...feeEdit, { user_id: 'keys', role: 'Keys', fee: 100, status: 'pending' }], lineupBase: ['u1', 'u2'] },
    });
    await q.processSyncQueue();
    expect(sentRows().find((r) => r.user_id === 'keys')).toEqual({ user_id: 'keys', role: 'Keys', fee: 100, status: 'pending' });
    expect(deletes()).toHaveLength(0);
  });

  it('a change queued by an older build (no base) still keeps the roles', async () => {
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 400 }, extras: { lineup: feeEdit } });
    await q.processSyncQueue();
    expect(sentRows().map((r) => r.role)).toEqual(['Vocals', 'Bass']);
  });
});

describe('saveLineupEdit', () => {
  it('offline: queues the lineup the sheet showed with the change', async () => {
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    try {
      const edits = await import('@/lib/services/eventEdits');
      const r = await edits.saveLineupEdit(
        { eventId: 'e1', bandId: 'b1', eventType: 'wedding', title: 'Wedding', date: '2026-12-20', time: '20:00', actorId: 'u1', actorName: 'Alice', loadedIds: ['u1', 'u2'] },
        feeEdit,
        null,
      );
      expect(r.offline).toBe(true);
      const queued = await q.getPendingMutations();
      expect(queued[0].payload.extras).toEqual({ lineup: feeEdit, lineupBase: ['u1', 'u2'] });
    } finally {
      Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    }
  });

  it('online: a stale sheet never removes the member added meanwhile', async () => {
    const edits = await import('@/lib/services/eventEdits');
    const r = await edits.saveLineupEdit(
      { eventId: 'e1', bandId: 'b1', eventType: 'wedding', title: 'Wedding', date: '2026-12-20', time: '20:00', actorId: 'u1', actorName: 'Alice', loadedIds: ['u1', 'u2'] },
      feeEdit,
      null,
    );
    expect(r.error).toBeNull();
    expect(r.removed).toEqual([]);
    expect(deletes()).toHaveLength(0);
  });
});
