// @vitest-environment jsdom
// Second audit E1: an edit kept on this device wrote every field of the form when it was sent, over what
// another admin had changed meanwhile. Only its own changes go, over the values it was made on; the same
// field changed there too is kept in "Not saved" with both versions.
import { describe, it, expect, beforeEach, vi } from 'vitest';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ events: {} as Record<string, Row>, writes: [] as Row[], fail: 0, loseAnswer: 0, stamp: 0 }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: (_c: string, id: string) => ({
          maybeSingle: async () => ({ data: table === 'events' && db.events[id] ? { ...db.events[id] } : null, error: null }),
          then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
        }),
      }),
      update: (values: Row) => ({
        eq: (_c: string, id: string) => ({
          eq: (_u: string, at: string) => ({
            select: async () => {
              if (db.fail-- > 0) return { data: null, error: { message: 'boom', code: 'P0001' } };
              if (db.events[id]?.updated_at !== at) return { data: [], error: null };
              Object.assign(db.events[id], values, { updated_at: `s${++db.stamp}` });
              db.writes.push(values);
              if (db.loseAnswer-- > 0) return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
              return { data: [{ id }], error: null };
            },
          }),
        }),
      }),
    }),
    rpc: async () => ({ data: [], error: null }),
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => crypto.randomUUID() }));
vi.mock('@/lib/services/notifications', () => ({ notifyEventMembersCreated: vi.fn(), notifyEventMembersRemoved: vi.fn() }));

let q: typeof import('@/lib/offline/syncQueue');
let box: typeof import('@/lib/liveOutbox');
const opened = { title: 'Gig', event_date: '2027-01-23', start_time: '20:00', end_time: '23:00', notes: null };
const now = () => db.events.e1;
const edit = (updates: Row, from: Row = opened) => q.enqueueMutation('update_event', { eventId: 'e1', updates: { ...updates, _isPendingSync: true }, opened: from });
const they = (patch: Row) => Object.assign(db.events.e1, patch, { updated_at: `t${++db.stamp}` });
const kept = () => box.readRefusedLiveOps('u1') as any[];

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.assign(db, { writes: [], fail: 0, loseAnswer: 0, stamp: 0 });
  db.events = { e1: { id: 'e1', status: 'confirmed', updated_at: 's0', ...opened, start_time: '20:00:00', end_time: '23:00:00' } };
  q = await import('@/lib/offline/syncQueue');
  box = await import('@/lib/liveOutbox');
  q.setOfflineQueueUser('u1');
});

describe('an edit sent from the queue', () => {
  it('writes its own fields only: the day set there stays', async () => {
    await edit({ notes: 'PA' });
    they({ event_date: '2027-01-24', title: 'Late gig' });
    expect(await q.processSyncQueue()).toMatchObject({ synced: 1, dropped: 0 });
    expect(db.writes).toEqual([{ notes: 'PA' }]);
    expect(now()).toMatchObject({ event_date: '2027-01-24', title: 'Late gig', notes: 'PA' });
  });

  it('the same field there too: theirs stays, both are kept, the rest goes in', async () => {
    await edit({ notes: 'Mine', title: 'New' });
    they({ notes: 'Theirs' });
    const res = await q.processSyncQueue();
    expect(now()).toMatchObject({ notes: 'Theirs', title: 'New' });
    expect(res.droppedMutations).toMatchObject([{ changed: 'row', kept: true, reason: 'refused' }]);
    expect(kept()).toMatchObject([{ kind: 'eventChange', eventId: 'e1', clash: { unit: 'notes', mine: { notes: 'Mine' }, theirs: { notes: 'Theirs' } } }]);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  // Walk 5: "Back online · 1 change sent", then "part of your changes wasn't saved".
  it('what is said once back online never counts as sent a change kept in "Not saved"', async () => {
    const said = vi.fn();
    await edit({ notes: 'Mine', title: 'New' });
    they({ notes: 'Theirs' });
    await q.processSyncQueue(said);
    expect(said.mock.calls).toEqual([['Back online · 1 change wasn’t saved']]);
  });

  it('one gone, one not: both said', async () => {
    const said = vi.fn();
    db.events.e2 = { ...db.events.e1, id: 'e2' };
    await edit({ notes: 'Mine' });
    await q.enqueueMutation('update_event', { eventId: 'e2', updates: { notes: 'PA', _isPendingSync: true }, opened });
    they({ notes: 'Theirs' });
    await q.processSyncQueue(said);
    expect(said.mock.calls).toEqual([['Back online · 1 change sent · 1 change wasn’t saved']]);
  });

  it('its answer lost: sent again it finds itself there, and nothing is refused', async () => {
    db.loseAnswer = 1;
    await edit({ notes: 'Mine' });
    await q.processSyncQueue(undefined, { force: true });
    await q.processSyncQueue(undefined, { force: true });
    expect(now().notes).toBe('Mine');
    expect(kept()).toEqual([]);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('two edits of the field in a row, changed there: one entry, with the last one typed', async () => {
    await edit({ notes: 'First' });
    await edit({ notes: 'Second' }, { ...opened, notes: 'First' });
    they({ notes: 'Theirs' });
    await q.processSyncQueue(undefined, { force: true });
    expect(now().notes).toBe('Theirs');
    expect(kept().map((o) => o.clash.mine.notes)).toEqual(['Second']);
  });

  it('two in a row, nothing changed there: the last one stays', async () => {
    await edit({ notes: 'First' });
    await edit({ notes: 'Second' }, { ...opened, notes: 'First' });
    await q.processSyncQueue(undefined, { force: true });
    expect(now().notes).toBe('Second');
    expect(kept()).toEqual([]);
  });

  it('the first given up: the second goes over what the first was made on', async () => {
    await edit({ notes: 'First' });
    await edit({ notes: 'Second' }, { ...opened, notes: 'First' });
    db.fail = q.MAX_RETRIES;
    for (let i = 0; i < q.MAX_RETRIES + 1; i++) await q.processSyncQueue(undefined, { force: true });
    expect(now().notes).toBe('Second');
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('no room in "Not saved": it waits here, nothing is lost', async () => {
    while (box.keepRefused('u1', { kind: 'eventChange', action: 'update', title: 'x', fields: [] } as never, 'refused'));
    await edit({ notes: 'Mine' });
    they({ notes: 'Theirs' });
    await q.processSyncQueue(undefined, { force: true });
    expect(now().notes).toBe('Theirs');
    expect((await q.getPendingMutations()).map((m) => m.payload.updates.notes)).toEqual(['Mine']);
  });

  it('"Use mine": goes over theirs, and leaves the list; changed once more there, it is asked again', async () => {
    const { sendMineAgain } = await import('@/lib/offline/mineAgain');
    await edit({ notes: 'Mine' });
    they({ notes: 'Theirs' });
    await q.processSyncQueue(undefined, { force: true });
    await sendMineAgain('u1', kept()[0]);
    expect(kept()).toEqual([]);
    they({ notes: 'Theirs, later' });
    await q.processSyncQueue(undefined, { force: true });
    expect(kept()).toMatchObject([{ clash: { mine: { notes: 'Mine' }, theirs: { notes: 'Theirs, later' } } }]);
    await sendMineAgain('u1', kept()[0]);
    await q.processSyncQueue(undefined, { force: true });
    expect(now().notes).toBe('Mine');
  });
});
