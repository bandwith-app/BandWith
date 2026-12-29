// @vitest-environment jsdom
/**
 * Re-check of #742 (R4): a gig or rehearsal saved offline (or on a slow network) invites its
 * lineup once it syncs: once, after the lineup, never a past or cancelled one.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fakeDb, type FakeDb } from '@/lib/__tests__/fakeDb';

const server = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (t: string) => server.db.from(t),
    rpc: async (fn: string) => ({ data: fn === 'bw_event_member_money' ? (server.db.tables.fees ?? []) : 1, error: null }),
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: vi.fn(async (data: any, members: any[]) => {
    const rows = (server.db.tables.events ??= []);
    if (rows.some((r) => r.id === data.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
    rows.push({ ...data });
    (server.db.tables.event_members ??= []).push(...(members ?? []).map((m) => ({ ...m, id: `em-${m.user_id}`, event_id: data.id })));
    return { data: { ...data }, error: null };
  }),
  updateEvent: vi.fn(async () => ({ data: {}, error: null })),
  deleteEvent: vi.fn(),
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
}));
vi.mock('@/lib/services/songs', () => ({ createSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), updateSetlist: vi.fn() }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'me', newLocalId: () => 'id-1' }));
vi.mock('@/lib/services/eventTasks', () => ({ syncEventTasks: vi.fn(async () => ({ error: null })), withTaskClientIds: (d: unknown) => d }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const invite = { bandId: 'b1', eventType: 'gig', actorId: 'me', actorName: 'Ada' };
const gig = { id: 'offline_ev_1', band_id: 'b1', title: 'Club night', event_date: '2099-12-01', start_time: '20:00', status: 'confirmed' };
const lineup = [{ id: 'me', status: 'confirmed' }, { id: 'sam', status: 'pending' }, { id: 'nina', status: 'pending' }];
const told = () => (server.db.tables.notifications ?? []).map((n) => n.user_id).sort();

let q: typeof import('@/lib/offline/syncQueue');
const load = async () => {
  vi.resetModules();
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('me');
};
beforeEach(async () => {
  localStorage.clear();
  server.db = fakeDb();
  await load();
});

const create = (eventData: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  q.enqueueMutation('create_event', { eventData: { ...gig, ...eventData }, memberIds: lineup, clientId: ID, extras: { invite }, ...extra }, 'offline_ev_1');

describe('R4: invites after an offline save syncs', () => {
  it('the lineup is invited, not the admin, and not twice by a second sync', async () => {
    await create();
    await q.processSyncQueue();
    expect(told()).toEqual(['nina', 'sam']);
    await create();
    await q.processSyncQueue();
    expect(told()).toEqual(['nina', 'sam']);
  });

  it('the app closed before the invites went: the next sync sends them', async () => {
    server.db.fail.notifications = [{ error: { message: 'Failed to fetch' } }];
    await create();
    await q.processSyncQueue();
    expect(told()).toEqual([]);
    await load();
    await q.processSyncQueue(undefined, { force: true });
    expect(told()).toEqual(['nina', 'sam']);
  });

  it.each([
    ['past', { event_date: '2020-01-01' }],
    ['cancelled', { status: 'cancelled' }],
    ['a draft', { status: 'draft' }],
  ])('%s: nobody is invited', async (_name, over) => {
    await create(over);
    await q.processSyncQueue();
    expect(told()).toEqual([]);
  });

  // Review of walk 11, 7: the phone's date alone dropped it, and nobody was told.
  describe('written with no signal, sent past midnight', () => {
    const ymd = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const said: string[] = [];
    const listen = (e: Event) => void said.push((e as CustomEvent).detail.message);
    beforeEach(() => { said.length = 0; window.addEventListener('bw:toast', listen); });
    afterEach(() => window.removeEventListener('bw:toast', listen));

    it('the day may still be on where the band is: they are invited', async () => {
      await create({ event_date: ymd(-1) });
      await q.processSyncQueue();
      expect(told()).toEqual(['nina', 'sam']);
      expect(said).toEqual([]);
    });
    it('really over: nobody is, and who wrote it is told', async () => {
      await create({ event_date: ymd(-3) });
      await q.processSyncQueue();
      expect(told()).toEqual([]);
      expect(said).toEqual(['Nobody was notified about "Club night": its date has passed.']);
    });
  });

  it('who has answered meanwhile is left out', async () => {
    await create({}, { memberIds: [{ id: 'sam', status: 'confirmed' }, { id: 'nina', status: 'pending' }] });
    await q.processSyncQueue();
    expect(told()).toEqual(['nina']);
  });

  it('an edit: only who it added, and only once the lineup is saved', async () => {
    server.db.tables.events = [{ ...gig, id: ID }];
    server.db.tables.event_members = [{ id: 'em-sam', event_id: ID, user_id: 'sam', status: 'pending' }];
    const extras = {
      lineup: [{ user_id: 'sam', fee: 0, status: 'pending' }, { user_id: 'nina', fee: 0, status: 'pending' }],
      lineupBase: ['sam'],
      invite: { ...invite, ids: ['nina'] },
    };
    server.db.fail.event_members = [{ error: { message: 'Failed to fetch' } }];
    // saveEventLineup is a server function here: it adds the rows.
    vi.doMock('@/lib/services/eventMemberMoney', () => ({
      saveEventLineup: async (eventId: string, rows: any[]) => {
        const fault = server.db.fail.event_members?.shift();
        if (fault) return { error: fault.error };
        for (const r of rows) {
          if (!server.db.tables.event_members.some((m) => m.user_id === r.user_id)) server.db.tables.event_members.push({ ...r, id: `em-${r.user_id}`, event_id: eventId });
        }
        return { error: null };
      },
      getEventMemberMoney: async () => ({ data: server.db.tables.fees ?? [], error: null }),
    }));
    await load();
    await q.enqueueMutation('update_event', { eventId: ID, updates: {}, extrasOnly: true, extras });
    await q.processSyncQueue();
    expect(told()).toEqual([]);
    await q.processSyncQueue(undefined, { force: true });
    expect(told()).toEqual(['nina']);
  });

  it('the fee it names is the one saved now (#742 T3)', async () => {
    server.db.tables.events = [{ ...gig, id: ID }];
    server.db.tables.event_members = [{ id: 'em-sam', event_id: ID, user_id: 'sam', status: 'pending' }];
    server.db.tables.fees = [{ event_id: ID, user_id: 'sam', fee: 200, paid_at: null }];
    await q.enqueueMutation('update_event', { eventId: ID, updates: {}, extrasOnly: true, extras: { invite: { ...invite, ids: ['sam'], memberFees: { sam: 100 } } } });
    await q.processSyncQueue();
    expect((server.db.tables.notifications ?? []).map((n) => n.data.member_fee)).toEqual([200]);
  });

  it('two edits before the create synced: the people of both are invited', async () => {
    await create({}, { memberIds: [], extras: undefined });
    const edit = (ids: string[], invited: string[]) =>
      q.enqueueMutation('update_event', {
        eventId: 'offline_ev_1',
        updates: {},
        extras: { lineup: ids.map((user_id) => ({ user_id, fee: 0, status: 'pending' })), invite: { ...invite, ids: invited } },
      });
    await edit(['sam'], ['sam']);
    await edit(['sam', 'nina'], ['nina']);
    await q.processSyncQueue();
    expect(told()).toEqual(['nina', 'sam']);
  });

  it('an edit made before the create synced keeps everyone invited', async () => {
    await create();
    await q.enqueueMutation('update_event', { eventId: 'offline_ev_1', updates: { title: 'Late show' }, extras: { invite: { ...invite, ids: [] } } });
    await q.processSyncQueue();
    expect(told()).toEqual(['nina', 'sam']);
  });
});
