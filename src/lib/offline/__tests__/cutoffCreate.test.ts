// @vitest-environment jsdom
// Codex review 12-13 A6: a create cut off after the event row (the answer
// lost) is repaired on the retry that meets the duplicate key: the lineup,
// and for a personal gig its one earnings row.
import { describe, it, expect, beforeEach, vi } from 'vitest';

type Call = { table: string; chain: { m: string; a: unknown[] }[] };
const mocks = vi.hoisted(() => ({
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
  createSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(),
  syncEventTasks: vi.fn(),
  calls: [] as any[],
  rpc: [] as any[],
  respond: (_c: any): any => ({ data: null, error: null }),
}));

const query = (table: string) => {
  const call: Call = { table, chain: [] };
  const done = () => {
    mocks.calls.push(call);
    return mocks.respond(call);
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
  createEvent: mocks.createEvent,
  updateEvent: mocks.updateEvent,
  deleteEvent: mocks.deleteEvent,
  createPersonalGig: mocks.createPersonalGig,
  updatePersonalGig: mocks.updatePersonalGig,
}));
vi.mock('@/lib/services/songs', () => ({ createSetlist: mocks.createSetlist, replaceSetlistSongs: mocks.replaceSetlistSongs, updateSetlist: vi.fn() }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => 'id-1' }));
vi.mock('@/lib/services/eventTasks', () => ({ syncEventTasks: mocks.syncEventTasks, withTaskClientIds: (d: unknown) => d }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));
vi.mock('@/lib/services/notifications', () => ({ notifyEventMembersCreated: vi.fn(), notifyEventMembersRemoved: vi.fn() }));

const pgError = (code: string, message = `pg ${code}`) => Object.assign(new Error(message), { code });
const has = (c: Call, m: string) => c.chain.some((x) => x.m === m);
const stored = (u = 'u1') => JSON.parse(localStorage.getItem(`bw:offline_queue:${u}`) || 'null');

let q: typeof import('@/lib/offline/syncQueue');
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.values(mocks).forEach((m) => typeof m === 'function' && 'mockReset' in m && (m as any).mockReset());
  mocks.calls.length = 0;
  mocks.rpc.length = 0;
  mocks.respond = () => ({ data: null, error: null });
  mocks.createEvent.mockImplementation(async (d: any) => ({ data: { id: d.id || 'srv' }, error: null }));
  mocks.updateEvent.mockResolvedValue({ data: {}, error: null });
  mocks.createPersonalGig.mockImplementation(async (i: any) => ({ data: { id: i.id || 'srv' }, error: null }));
  mocks.updatePersonalGig.mockResolvedValue({ data: {}, error: null });
  mocks.syncEventTasks.mockResolvedValue({ error: null });
  mocks.createSetlist.mockResolvedValue({ data: { id: 'sl-new' }, error: null });
  mocks.replaceSetlistSongs.mockResolvedValue({ error: null });
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('u1');
});

describe('duplicate-key recovery after a cut-off create', () => {
  it('personal gig: the solo earnings row is added', async () => {
    mocks.createPersonalGig.mockResolvedValue({ data: null, error: pgError('23505', 'duplicate key value violates unique constraint "events_pkey"') });
    await q.enqueueMutation('create_event', {
      eventData: { id: 'offline_ev_1', _tempId: 'offline_ev_1' }, isPersonalGig: true,
      personalGigInput: { userId: 'u1', title: 'Solo', eventDate: '2026-12-20', fee: 300 },
      memberIds: [{ user_id: 'u1', role: 'solo', fee: 300, status: 'confirmed' }],
      clientId: '22222222-2222-4222-8222-222222222222',
    }, 'offline_ev_1');
    const r = await q.processSyncQueue();
    expect(r.synced).toBe(1);
    expect(stored()).toEqual([]);
    const up = mocks.calls.find((c) => c.table === 'event_members' && has(c, 'upsert'))!;
    expect(up).toBeTruthy();
    expect(up.chain.find((x: { m: string; a: unknown[] }) => x.m === 'upsert')!.a[0]).toEqual([
      { event_id: '22222222-2222-4222-8222-222222222222', user_id: 'u1', role: 'solo', fee: 300, status: 'confirmed' },
    ]);
  });

  it('personal gig queued by an older build (no memberIds): the row is built from the gig', async () => {
    mocks.createPersonalGig.mockResolvedValue({ data: null, error: pgError('23505') });
    await q.enqueueMutation('create_event', {
      eventData: { id: 'offline_ev_3', _tempId: 'offline_ev_3' }, isPersonalGig: true,
      personalGigInput: { userId: 'u1', title: 'Solo', eventDate: '2026-12-20', fee: 120 },
      clientId: '33333333-3333-4333-8333-333333333333',
    }, 'offline_ev_3');
    await q.processSyncQueue();
    const up = mocks.calls.find((c) => c.table === 'event_members' && has(c, 'upsert'))!;
    expect((up.chain.find((x: { m: string; a: unknown[] }) => x.m === 'upsert')!.a[0] as any[])[0]).toMatchObject({ user_id: 'u1', role: 'solo', fee: 120 });
  });

  it('personal gig edited while pending: the replay that meets the first row applies the edit (review of #565)', async () => {
    mocks.createPersonalGig.mockResolvedValue({ data: null, error: pgError('23505') });
    const clientId = '55555555-5555-4555-8555-555555555555';
    await q.enqueueMutation('create_event', {
      eventData: { id: 'offline_ev_5', _tempId: 'offline_ev_5' }, isPersonalGig: true,
      personalGigInput: { userId: 'u1', title: 'Solo', eventDate: '2026-12-20', fee: 100 },
      memberIds: [{ user_id: 'u1', role: 'solo', fee: 100, status: 'confirmed' }],
      clientId,
    }, 'offline_ev_5');
    await q.enqueueMutation('update_event', {
      eventId: 'offline_ev_5', updates: { title: 'Solo at Blue Note' }, isPersonalGig: true,
      personalGigInput: { eventId: 'offline_ev_5', userId: 'u1', title: 'Solo at Blue Note', eventDate: '2026-12-20', fee: 250 },
    });
    const r = await q.processSyncQueue();
    expect(r.synced).toBeGreaterThanOrEqual(1);
    expect(stored()).toEqual([]);
    expect(mocks.updatePersonalGig).toHaveBeenCalledWith(expect.objectContaining({ eventId: clientId, title: 'Solo at Blue Note', fee: 250 }));
    // The repaired earnings row carries the edited fee, not the one typed at create time.
    const up = mocks.calls.find((c) => c.table === 'event_members' && has(c, 'upsert'))!;
    expect((up.chain.find((x: { m: string; a: unknown[] }) => x.m === 'upsert')!.a[0] as any[])[0]).toMatchObject({ fee: 250 });
  });

  it('personal gig, edit cannot be applied (signal lost): the create stays queued', async () => {
    mocks.createPersonalGig.mockResolvedValue({ data: null, error: pgError('23505') });
    mocks.updatePersonalGig.mockResolvedValue({ data: null, error: new Error('TypeError: Failed to fetch') });
    await q.enqueueMutation('create_event', {
      eventData: { id: 'offline_ev_6', _tempId: 'offline_ev_6' }, isPersonalGig: true,
      personalGigInput: { userId: 'u1', title: 'Solo', eventDate: '2026-12-20', fee: 100 },
      clientId: '66666666-6666-4666-8666-666666666666',
    }, 'offline_ev_6');
    await q.enqueueMutation('update_event', {
      eventId: 'offline_ev_6', updates: { title: 'New' }, isPersonalGig: true,
      personalGigInput: { eventId: 'offline_ev_6', userId: 'u1', title: 'New', eventDate: '2026-12-20', fee: 100 },
    });
    await q.processSyncQueue();
    expect(stored().map((m: any) => m.type)).toEqual(['create_event', 'update_event']);
    // The signal back: the edit goes on the gig that is there.
    mocks.updatePersonalGig.mockReset().mockResolvedValue({ data: null, error: null });
    await q.processSyncQueue();
    expect(mocks.updatePersonalGig.mock.calls[0][0]).toMatchObject({ eventId: '66666666-6666-4666-8666-666666666666', title: 'New' });
    expect(stored()).toEqual([]);
  });

  it('personal gig not edited: the replay does not write the queued values over the server row', async () => {
    mocks.createPersonalGig.mockResolvedValue({ data: null, error: pgError('23505') });
    await q.enqueueMutation('create_event', {
      eventData: { id: 'offline_ev_7', _tempId: 'offline_ev_7' }, isPersonalGig: true,
      personalGigInput: { userId: 'u1', title: 'Solo', eventDate: '2026-12-20', fee: 100 },
      clientId: '77777777-7777-4777-8777-777777777777',
    }, 'offline_ev_7');
    await q.processSyncQueue();
    expect(mocks.updatePersonalGig).not.toHaveBeenCalled();
  });

  it('band gig: the lineup repair loses the signal: the create stays queued, then is repaired', async () => {
    mocks.createEvent.mockResolvedValue({ data: null, error: pgError('23505') });
    let fail = true;
    mocks.respond = (c) => (c.table === 'event_members' && fail ? { data: null, error: new Error('TypeError: Failed to fetch') } : { data: null, error: null });
    await q.enqueueMutation('create_event', {
      eventData: { id: 'offline_ev_2', _tempId: 'offline_ev_2', band_id: 'b1', title: 'Gig' },
      memberIds: [{ user_id: 'u2', role: 'Bass', fee: 100, status: 'pending' }],
      clientId: '11111111-1111-4111-8111-111111111111',
    }, 'offline_ev_2');
    const r = await q.processSyncQueue();
    expect(r.synced).toBe(0);
    expect(stored()).toHaveLength(1);
    fail = false;
    const r2 = await q.processSyncQueue(undefined, { force: true });
    expect(r2.synced).toBe(1);
    expect(stored()).toEqual([]);
  });

  it('band gig: a refused lineup repair (not the signal) does not block the gig', async () => {
    mocks.createEvent.mockResolvedValue({ data: null, error: pgError('23505') });
    mocks.respond = (c) => (c.table === 'event_members' ? { data: null, error: pgError('42501', 'permission denied') } : { data: null, error: null });
    await q.enqueueMutation('create_event', {
      eventData: { id: 'offline_ev_4', _tempId: 'offline_ev_4', band_id: 'b1', title: 'Gig' },
      memberIds: [{ user_id: 'u2', role: 'Bass', fee: 100, status: 'pending' }],
      clientId: '44444444-4444-4444-8444-444444444444',
    }, 'offline_ev_4');
    const r = await q.processSyncQueue();
    expect(r.synced).toBe(1);
  });
});
