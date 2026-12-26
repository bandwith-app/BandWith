/**
 * Journeys, Dec 26: a poll is told by the phone after it is published, and a new one gets its dates
 * after it is made. The app closed in between, it had no dates or nobody was asked. What to finish is
 * kept on the device first, and done when the app opens again: once each, and only while it is open.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  /** The app is closed as it writes this table: no answer ever comes. */
  closed: '',
  noSignal: '',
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
        if (db.closed === table) return new Promise(() => {});
        if (table === 'notifications' && db.refused) return { data: null, error: { code: '42501', message: 'permission denied' } };
        if (db.noSignal === table) return { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } };
        const added = [payload].flat() as Row[];
        if (added.some((a) => a.id && rows.some((r) => r.id === a.id))) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        rows.push(...added);
        return { data: one ? added[0] : added, error: null };
      }
      const found = rows.filter((r) => tests.every((x) => x(r)));
      if (op === 'update') found.forEach((r) => Object.assign(r, payload));
      if (op === 'delete') db.tables[table] = rows.filter((r) => !found.includes(r));
      return { data: one ? (found[0] ?? null) : found, error: null };
    };
    const q: any = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (ok: any, no: any) => Promise.resolve(run()).then(ok, no);
        return (...args: any[]) => {
          if (prop === 'insert' || prop === 'update') { op = String(prop); payload = args[0]; }
          if (prop === 'delete') op = 'delete';
          if (prop === 'in') tests.push((r) => args[1].includes(r[args[0]]));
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
      rpc: async (fn: string, a: Row) => {
        if (fn !== 'bw_publish_rehearsal_proposal') return { data: null, error: null };
        Object.assign(db.tables.rehearsal_polls[0], { status: 'polling' });
        db.tables.rehearsal_poll_options = a.p_options.map((o: Row) => ({ ...o, poll_id: a.p_poll_id }));
        return { data: { published: true, band_id: 'b1', invited_user_ids: [] }, error: null };
      },
      from,
    },
  };
});
vi.mock('../events', () => ({ createEvent: vi.fn() }));

import { createOrPublishAdminPoll } from '../rehearsalPolls';
import { getPendingMutations, markAnswerSending, processSyncQueue, setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const ID = '10000009-0000-4000-8000-000000000009';
const slots = [{ proposed_date: '2099-01-06', start_time: '19:00' }, { proposed_date: '2099-01-07', start_time: '19:00' }];
const publish = (over: object = {}) => createOrPublishAdminPoll({ bandId: 'b1', adminId: 'ada', title: 'January rehearsal', timeSlots: slots, clientId: ID, ...over });
const told = () => (db.tables.notifications ?? []).map((n) => n.user_id).sort();
const dates = () => (db.tables.rehearsal_poll_options ?? []).map((o) => o.proposed_date).sort();
/** Published, and closed as it writes `at`. Another start of the app knows nothing of what was being sent. */
const closedAt = async (at: string, over: object = {}) => {
  db.closed = at;
  void publish(over);
  await new Promise((r) => setTimeout(r, 80));
  db.closed = '';
  for (const m of await getPendingMutations()) markAnswerSending(m.payload.requestId, false);
};
const openAgain = () => processSyncQueue(undefined, { force: true });

beforeEach(() => {
  localStorage.clear();
  Object.assign(db, { closed: '', noSignal: '', refused: false });
  db.tables = {
    rehearsal_polls: [],
    rehearsal_poll_options: [],
    band_members: ['ada', 'ben', 'cleo'].map((user_id) => ({ band_id: 'b1', user_id, is_active: true })),
    notifications: [],
  };
  setOfflineQueueUser('ada');
  setDeviceAccount('ada');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  setOfflineQueueUser(null);
  __resetDeviceAccount();
});

describe('a poll published, and the app closed before the band was asked', () => {
  it('all well: they are asked at once, and nothing waits', async () => {
    expect((await publish()).error).toBeNull();
    expect(told()).toEqual(['ben', 'cleo']);
    expect(await getPendingMutations()).toEqual([]);
  });
  it('closed before they were asked: asked when it opens again, once', async () => {
    await closedAt('notifications');
    expect(told()).toEqual([]);
    await openAgain();
    await openAgain();
    expect(told()).toEqual(['ben', 'cleo']);
    expect(dates()).toEqual(['2099-01-06', '2099-01-07']);
    expect(await getPendingMutations()).toEqual([]);
  });
  it('closed before its dates were saved: saved, then they are asked', async () => {
    await closedAt('rehearsal_poll_options');
    expect(db.tables.rehearsal_polls).toHaveLength(1);
    await openAgain();
    expect(dates()).toEqual(['2099-01-06', '2099-01-07']);
    expect(told()).toEqual(['ben', 'cleo']);
  });
  it('closed before it was made: nothing is made up', async () => {
    await closedAt('rehearsal_polls');
    await openAgain();
    expect([db.tables.rehearsal_polls, dates(), told(), await getPendingMutations()]).toEqual([[], [], [], []]);
  });
  it('a member’s proposal published: the same', async () => {
    db.tables.rehearsal_polls = [{ id: ID, band_id: 'b1', title: 'January rehearsal', status: 'proposed', created_by: 'ben' }];
    await closedAt('notifications', { pollId: ID });
    await openAgain();
    expect(told()).toEqual(['ben', 'cleo']);
    expect(dates()).toEqual(['2099-01-06', '2099-01-07']);
  });
  it('only who it is for, and not who answered since', async () => {
    db.tables.band_members.push({ band_id: 'b1', user_id: 'dan', is_active: true });
    await closedAt('notifications', { invitedUserIds: ['ben', 'cleo'] });
    db.tables.rehearsal_poll_votes = [{ poll_id: ID, user_id: 'cleo' }];
    await openAgain();
    expect(told()).toEqual(['ben']);
  });
  it('closed or gone by since: nobody is asked', async () => {
    await closedAt('notifications');
    db.tables.rehearsal_polls[0].status = 'cancelled';
    await openAgain();
    expect(told()).toEqual([]);
    db.tables.rehearsal_polls = [];
    db.tables.rehearsal_poll_options = [];
    await closedAt('notifications');
    db.tables.rehearsal_poll_options.forEach((o) => { o.proposed_date = '2020-01-06'; });
    await openAgain();
    expect([told(), await getPendingMutations()]).toEqual([[], []]);
  });
  it('refused: the form says so, and its own Try again asks them once', async () => {
    db.refused = true;
    expect((await publish()).error).toMatchObject({ code: 'poll_notify_failed' });
    db.refused = false;
    expect((await publish()).error).toBeNull();
    await openAgain();
    expect(told()).toEqual(['ben', 'cleo']);
    expect(await getPendingMutations()).toEqual([]);
  });
  it('the signal went as they were asked: they are, by itself, once it is back', async () => {
    db.noSignal = 'notifications';
    expect((await publish()).error).toMatchObject({ code: 'poll_notify_failed' });
    db.noSignal = '';
    await openAgain();
    expect(told()).toEqual(['ben', 'cleo']);
  });
});
