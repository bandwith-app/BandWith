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
