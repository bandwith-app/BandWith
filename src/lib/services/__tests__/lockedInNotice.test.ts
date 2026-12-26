/**
 * Journeys, Dec 26: a poll was locked in and the app closed before its notices were written: the
 * rehearsal was there and nobody was told, nor did anybody know. What to tell is kept on the device
 * before the rehearsal is made and sent when the app opens again: once each, and as it is by then.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  /** The app is closed (or the signal lost) before the notices leave. */
  closed: false,
  refused: false,
}));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op = 'select';
    let payload: any = null;
    const tests: ((r: Row) => boolean)[] = [];
    let one = false;
    const run = (): any => {
      const rows = (db.tables[table] ??= []);
      if (op === 'insert') {
        if (table === 'notifications' && db.closed) return new Promise(() => {});
        if (table === 'notifications' && db.refused) return { data: null, error: { code: '42501', message: 'permission denied' } };
        const added = [payload].flat() as Row[];
        if (added.some((a) => a.id && rows.some((r) => r.id === a.id))) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        rows.push(...added);
        return { data: added, error: null };
      }
      const found = rows.filter((r) => tests.every((x) => x(r)));
      if (op === 'update') found.forEach((r) => Object.assign(r, payload));
      return { data: one ? (found[0] ?? null) : found, error: null };
    };
    const q: any = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (ok: any, no: any) => Promise.resolve(run()).then(ok, no);
        return (...args: any[]) => {
          if (prop === 'insert' || prop === 'update') { op = String(prop); payload = args[0]; }
          if (prop === 'eq') tests.push((r) => r[args[0]] === args[1]);
          if (prop === 'not' && args[1] === 'in') tests.push((r) => !args[2].includes(String(r[args[0]])));
          if (prop === 'single' || prop === 'maybeSingle') one = true;
          return q;
        };
      },
    });
    return q;
  };
  return {
    isDemoMode: false,
    getSafeUser: async () => ({ data: { user: { id: 'ada' } } }),
    supabase: {
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: { user: { id: 'ada' } } } }) },
      rpc: async () => ({ data: null, error: null }),
      from,
    },
  };
});
const createEvent = vi.hoisted(() => vi.fn());
vi.mock('../eventMemberMoney', async (orig) => ({
  ...(await orig<object>()),
  saveEventLineup: async (event_id: string, rows: Row[]) => {
    db.tables.event_members.push(...rows.map((r) => ({ event_id, user_id: r.user_id, status: r.status })));
    return { error: null };
  },
}));
vi.mock('../events', async (orig) => ({ ...(await orig<object>()), createEvent }));

import { finalizePollIntoRehearsal } from '../rehearsalPolls';
import { getPendingMutations, markAnswerSending, processSyncQueue, setOfflineQueueUser, subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { inviteRowId } from '@/lib/inviteIds';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const lockIn = () => finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Red Hook Rehearsal Room', adminId: 'ada' });
const told = () => (db.tables.notifications ?? []).map((n) => ({ to: n.user_id, body: n.body }));
const settle = () => new Promise((r) => setTimeout(r, 60));
/** Locked in, and the app closed before the notices left. */
const closedInBetween = async () => {
  db.closed = true;
  void lockIn();
  await vi.waitFor(() => expect(db.tables.rehearsal_polls[0].confirmed_event_id).toBeTruthy());
  await settle();
  db.closed = false;
  // Another start of the app knows nothing of what was being sent.
  markAnswerSending('locked:p1', false);
};
const openAgain = () => processSyncQueue(undefined, { force: true });

beforeEach(() => {
  localStorage.clear();
  db.closed = false;
  db.refused = false;
  db.tables = {
    rehearsal_polls: [{ id: 'p1', band_id: 'b1', title: 'First rehearsal', status: 'polling', confirmed_event_id: null, invited_user_ids: null }],
    rehearsal_poll_options: [{ id: 'o1', poll_id: 'p1', proposed_date: '2099-01-06', start_time: '20:00:00', end_time: '22:00:00' }],
    rehearsal_poll_votes: [],
    band_members: ['ada', 'ben', 'cleo'].map((user_id) => ({ band_id: 'b1', user_id, role: 'member', is_active: true })),
    events: [],
    event_members: [],
    notifications: [],
  };
  createEvent.mockReset();
  createEvent.mockImplementation(async (ev: Row, roster: Row[]) => {
    const row = { is_recurring: false, ...ev } as Row;
    db.tables.events.push(row);
    db.tables.event_members.push(...roster.map((r) => ({ event_id: row.id, user_id: r.user_id, status: r.status })));
    return { data: row, error: null };
  });
  setOfflineQueueUser('ada');
  setDeviceAccount('ada');
});
afterEach(async () => {
  setOfflineQueueUser(null);
  __resetDeviceAccount();
});

describe('a rehearsal locked in, and the app closed before the band was told', () => {
  it('all well: they are told at once, and nothing waits', async () => {
    expect((await lockIn()).unsent).toBeUndefined();
    expect(told().map((n) => n.to)).toEqual(['ben', 'cleo']);
    expect(await getPendingMutations()).toEqual([]);
    await openAgain();
    expect(told()).toHaveLength(2);
  });

  it('they are told when it opens again, once', async () => {
    await closedInBetween();
    expect(told()).toEqual([]);
    await openAgain();
    expect(told()).toEqual([
      { to: 'ben', body: 'Rehearsal locked in for Tue, Jan 6 at 8 PM (Red Hook Rehearsal Room).' },
      { to: 'cleo', body: 'Rehearsal locked in for Tue, Jan 6 at 8 PM (Red Hook Rehearsal Room).' },
    ]);
    expect(await getPendingMutations()).toEqual([]);
    await openAgain();
    expect(told()).toHaveLength(2);
  });

  it('somebody told already, their answer lost or from another device: only the others', async () => {
    db.tables.notifications = [];
    await closedInBetween();
    db.tables.notifications.push({ id: inviteRowId(db.tables.events[0].id, 'ben', 'locked:p1'), user_id: 'ben', body: 'told' });
    await openAgain();
    expect(told().map((n) => n.to)).toEqual(['ben', 'cleo']);
  });

  it('moved since: the day it is now', async () => {
    await closedInBetween();
    Object.assign(db.tables.events[0], { event_date: '2099-01-08', start_time: '19:30:00' });
    await openAgain();
    expect(told()[0].body).toBe('Rehearsal locked in for Thu, Jan 8 at 7:30 PM (Red Hook Rehearsal Room).');
    expect(db.tables.notifications[0].data).toMatchObject({ event_id: db.tables.events[0].id, date: '2099-01-08', time: '19:30' });
  });

  it.each([
    ['canceled', () => Object.assign(db.tables.events[0], { status: 'cancelled' })],
    ['deleted', () => (db.tables.events = [])],
    ['gone by', () => Object.assign(db.tables.events[0], { event_date: '2020-01-06' })],
  ])('%s since: nothing', async (_what, change) => {
    await closedInBetween();
    change();
    await openAgain();
    expect(told()).toEqual([]);
    expect(await getPendingMutations()).toEqual([]);
  });

  it('off the lineup since, or already said no: not told', async () => {
    await closedInBetween();
    db.tables.event_members = db.tables.event_members.filter((m) => m.user_id !== 'ben').map((m) => (m.user_id === 'cleo' ? { ...m, status: 'declined' } : m));
    await openAgain();
    expect(told()).toEqual([]);
  });

  it('no rehearsal was made: nothing waits, nobody is told', async () => {
    createEvent.mockResolvedValue({ data: null, error: { message: 'no' } });
    expect((await lockIn()).error).toBeTruthy();
    expect(await getPendingMutations()).toEqual([]);
    expect(told()).toEqual([]);
  });

  it('closed before the rehearsal was made: the poll opens again, and it says so', async () => {
    const said: string[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', hear);
    createEvent.mockImplementationOnce(() => new Promise(() => {}));
    void lockIn();
    await vi.waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(db.tables.rehearsal_polls[0].status).toBe('confirmed');
    for (const m of await getPendingMutations()) markAnswerSending(m.payload.requestId, false);
    await openAgain();
    await openAgain();
    window.removeEventListener('bw:toast', hear);
    expect(db.tables.rehearsal_polls[0].status).toBe('polling');
    expect(said).toEqual(['Your rehearsal wasn’t created. Try again.']);
    expect([told(), await getPendingMutations()]).toEqual([[], []]);
    // And it can be locked in now.
    expect((await lockIn()).error).toBeNull();
    expect(told()).toHaveLength(2);
  });

  it('closed as it was made, before its lineup and its poll were linked: both are, and they are told', async () => {
    createEvent.mockImplementationOnce((ev: Row) => { db.tables.events.push({ is_recurring: false, ...ev }); return new Promise(() => {}); });
    void lockIn();
    await vi.waitFor(() => expect(db.tables.events).toHaveLength(1));
    for (const m of await getPendingMutations()) markAnswerSending(m.payload.requestId, false);
    await openAgain();
    expect(db.tables.rehearsal_polls[0]).toMatchObject({ status: 'confirmed', confirmed_event_id: db.tables.events[0].id });
    expect(told().map((n) => n.to)).toEqual(['ben', 'cleo']);
  });

  it('while it is being locked in, it is not counted among what waits, nor sent by a sync', async () => {
    const counts: number[] = [];
    const off = subscribeToSyncQueue((n) => counts.push(n));
    db.closed = true;
    void lockIn();
    await vi.waitFor(() => expect(db.tables.rehearsal_polls[0].confirmed_event_id).toBeTruthy());
    await settle();
    expect(await getPendingMutations()).toHaveLength(1);
    db.closed = false;
    await openAgain();
    expect(told()).toEqual([]);
    expect(Math.max(0, ...counts)).toBe(0);
    off();
  });

  it('not written: said, kept, and Send it again tells them once', async () => {
    db.refused = true;
    const { unsent } = await lockIn();
    expect(unsent).toBeTruthy();
    expect(await getPendingMutations()).toHaveLength(1);
    db.refused = false;
    expect(await unsent!.retry()).toBe(true);
    expect(told()).toHaveLength(2);
    expect(await getPendingMutations()).toEqual([]);
  });
});
