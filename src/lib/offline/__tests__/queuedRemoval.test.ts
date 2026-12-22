// @vitest-environment jsdom
/**
 * Review 4 of the gig edits: someone taken off a lineup with no signal, or by a save whose answer
 * was lost, was never told. Told now by the sync: once, after the lineup, not who had declined.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, type FakeDb } from '@/lib/__tests__/fakeDb';

const server = vi.hoisted(() => ({ db: null as unknown as FakeDb, rowError: null as unknown, n: 0 }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (t: string) => server.db.from(t),
    rpc: async () => ({ data: 1, error: null }),
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: vi.fn(),
  updateEvent: vi.fn(async (id: string, updates: Record<string, unknown>) => {
    if (server.rowError) return { data: null, error: server.rowError };
    Object.assign(server.db.tables.events.find((e) => e.id === id)!, updates);
    return { data: {}, error: null };
  }),
  deleteEvent: vi.fn(),
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
}));
vi.mock('@/lib/services/songs', () => ({ createSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), updateSetlist: vi.fn() }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'me', newLocalId: () => `id-${++server.n}` }));
vi.mock('@/lib/services/eventTasks', () => ({ syncEventTasks: vi.fn(async () => ({ error: null })), withTaskClientIds: (d: unknown) => d }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));

let q: typeof import('@/lib/offline/syncQueue');
let removal: typeof import('@/lib/offline/queuedRemoval');
const load = async () => {
  vi.resetModules();
  q = await import('@/lib/offline/syncQueue');
  removal = await import('@/lib/offline/queuedRemoval');
  q.setOfflineQueueUser('me');
};
beforeEach(async () => {
  localStorage.clear();
  server.rowError = null;
  server.db = fakeDb({
    events: [{ id: 'e1', title: 'Club night', event_date: '2099-12-01', status: 'confirmed' }],
    event_members: [
      { id: 'm0', event_id: 'e1', user_id: 'me', status: 'confirmed' },
      { id: 'm1', event_id: 'e1', user_id: 'sam', status: 'confirmed' },
      { id: 'm2', event_id: 'e1', user_id: 'nina', status: 'declined' },
    ],
  });
  await load();
});
/** The page's own save, over the same lineup: the answer to "taken off" is lost. */
describe('taken off online, with the answer lost (review 5)', () => {
  const from = { bandId: 'b1', eventType: 'wedding', actorId: 'me', actorName: 'Alex Rivera', noticeId: 'page-1' };
  const page = async () => {
    const { pageLineupSave } = await import('@/lib/services/editPageSave');
    server.db.fail.event_members = [{ error: { message: 'Failed to fetch' }, lands: true }];
    const save = pageLineupSave('e1', [{ id: 'me', fee: 0 }], ['me', 'sam', 'nina'], 'me');
    await expect(save.takeOut()).rejects.toBeTruthy();
    return save;
  };
  it('the rest saves: they are told', async () => {
    const out = await (await page()).write();
    expect(out).toMatchObject({ error: null, removed: ['sam'], takenOff: ['sam', 'nina'] });
  });
  it('the gig is refused: they are told, and chosen again they are new', async () => {
    const save = await page();
    expect(save.toldOff()).toEqual([]);
    expect(save.unsettled()).toBe(true);
    await save.settle();
    expect(save.toldOff()).toEqual(['sam']);
    expect(save.takenOff()).toEqual(['sam', 'nina']);
    expect(save.unsettled()).toBe(false);
    await save.handOver(from);
    expect(await q.getPendingMutations()).toEqual([]);
  });
  // Review 7: nobody knew they had left, and a next save (or the page closed) told nobody.
  it('and who left can’t be read either: the queue tells them, once', async () => {
    const save = await page();
    const db = server.db;
    server.db = { ...db, from: () => { throw new Error('Failed to fetch'); } } as unknown as FakeDb;
    await expect(save.settle()).rejects.toBeTruthy();
    server.db = db;
    expect(save.unsettled()).toBe(true);
    await save.handOver(from);
    await save.handOver(from);
    expect(await q.getPendingMutations()).toHaveLength(1);
    await sync();
    expect(told()).toEqual([['sam', 'lineup_removed']]);
    expect(await q.getPendingMutations()).toEqual([]);
    // The page finds out later and tells them too: the same notice, once.
    await save.settle();
    expect(save.toldOff()).toEqual(['sam']);
    const { notifyEventMembersRemoved } = await import('@/lib/services/notifications');
    await notifyEventMembersRemoved('b1', 'e1', 'Club night', '2099-12-01', 'wedding', 'me', 'Alex Rivera', save.toldOff(), from.noticeId);
    expect(told()).toEqual([['sam', 'lineup_removed']]);
  });
  it('never left, as it turns out: the queue tells nobody', async () => {
    const save = await page();
    server.db.tables.event_members.push({ id: 'm3', event_id: 'e1', user_id: 'sam', status: 'confirmed' });
    await save.handOver(from);
    await sync();
    expect(told()).toEqual([]);
    expect(await q.getPendingMutations()).toEqual([]);
  });
});

const told = () => (server.db.tables.notifications ?? []).map((n) => [n.user_id, n.data.kind]);
const lineup = () => server.db.tables.event_members.map((m) => m.user_id);
const sync = () => q.processSyncQueue(undefined, { force: true });

/** Sam and Nina taken off, with no signal. */
const takeOff = (over: Record<string, unknown> = {}, ids: string[] = []) =>
  q.enqueueMutation('update_event', {
    eventId: 'e1',
    updates: { title: 'Club night, late set' },
    extras: {
      lineup: [{ user_id: 'me', fee: 0, status: 'confirmed' }],
      lineupBase: ['me', 'sam', 'nina'],
      lineupOnlyNew: true,
      removal: removal.newQueuedRemoval({ bandId: 'b1', eventType: 'gig', actorId: 'me', actorName: 'Ada', ids }),
    },
    ...over,
  });

describe('who a queued lineup takes off is told', () => {
  it('once it is saved, with the gig as it is then; not who had declined', async () => {
    await takeOff();
    await sync();
    expect(lineup()).toEqual(['me']);
    expect(told()).toEqual([['sam', 'lineup_removed']]);
    expect(server.db.tables.notifications[0].body).toContain('Club night, late set');
    await sync();
    expect(told()).toHaveLength(1);
  });

  it('taken off, then the gig refused for now and the app closed: told by the sync that saves it', async () => {
    server.rowError = { message: 'Failed to fetch' };
    await takeOff();
    await sync();
    expect(lineup()).toEqual(['me']);
    expect(told()).toEqual([]);
    server.rowError = null;
    await load();
    await sync();
    expect(told()).toEqual([['sam', 'lineup_removed']]);
  });

  it('taken off, then the gig refused for good: the edit is given up, they are told all the same (review 5)', async () => {
    server.rowError = { message: 'permission denied', code: '42501' };
    await takeOff();
    const dropped = [];
    for (let i = 0; i < 8; i++) dropped.push(...(await sync()).droppedMutations);
    expect(lineup()).toEqual(['me']);
    // The notice is not in what was given up: it was still to be sent (review 6).
    expect(dropped.map((d) => 'removal' in d.mutation.payload.extras)).toEqual([false]);
    expect(told()).toEqual([['sam', 'lineup_removed']]);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('only the notice refused, over and over: given up once, never made again', async () => {
    server.db.fail.notifications = Array.from({ length: 12 }, () => ({ error: { message: 'permission denied', code: '42501' } }));
    await takeOff();
    let dropped = 0;
    for (let i = 0; i < 9; i++) dropped += (await sync()).droppedMutations.length;
    expect(dropped).toBe(1);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('the notice sent and its answer lost: not twice', async () => {
    server.db.fail.notifications = [{ error: { message: 'Failed to fetch' }, lands: true }];
    await takeOff();
    await sync();
    await sync();
    expect(told()).toEqual([['sam', 'lineup_removed']]);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('taken off by the online try already: told by the queue', async () => {
    server.db.tables.event_members = server.db.tables.event_members.filter((m) => m.user_id === 'me');
    await takeOff({}, ['sam']);
    await sync();
    expect(told()).toEqual([['sam', 'lineup_removed']]);
  });

  it('put back meanwhile by another admin: not told', async () => {
    await takeOff({ extras: { removal: removal.newQueuedRemoval({ bandId: 'b1', eventType: 'gig', actorId: 'me', actorName: 'Ada', ids: ['sam'] }) }, extrasOnly: true, updates: {} });
    await sync();
    expect(told()).toEqual([]);
  });

  it('the gig cancelled before the rest was sent: the edit is refused, who had left is told', async () => {
    server.db.tables.event_members = server.db.tables.event_members.filter((m) => m.user_id === 'me');
    server.db.tables.events[0].status = 'cancelled';
    await takeOff({ editedAs: 'gig' }, ['sam']);
    const first = await sync();
    expect(first.droppedMutations).toMatchObject([{ changed: 'cancelled' }]);
    await sync();
    expect(told()).toEqual([['sam', 'lineup_removed']]);
    expect(server.db.tables.events[0].title).toBe('Club night');
    expect(await q.getPendingMutations()).toEqual([]);
  });
});
