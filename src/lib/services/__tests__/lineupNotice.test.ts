/**
 * Journeys, Dec 26: a gig made, or a lineup changed, is told by the phone after it is saved. The app
 * closed in between, who was added or taken off heard nothing. What to tell is kept on the device
 * before the save, and sent when the app opens again: once each, and only what is still true.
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
      rpc: async () => ({ data: null, error: null }),
      from,
    },
  };
});
vi.mock('../eventMemberMoney', async (orig) => ({
  ...(await orig<object>()),
  getEventMemberMoney: async () => ({ data: [], error: null }),
  saveEventLineup: async (event_id: string, rows: Row[]) => {
    for (const r of rows) if (!db.tables.event_members.some((m) => m.user_id === r.user_id)) db.tables.event_members.push({ id: `m-${r.user_id}`, event_id, user_id: r.user_id, status: r.status });
    return { error: null };
  },
}));

import { saveLineupEdit } from '../eventEdits';
import { notifyEventMembersCreated } from '../notifications';
import { lineupNotice } from '@/lib/offline/lineupNotice';
import { getPendingMutations, markAnswerSending, processSyncQueue, setOfflineQueueUser, subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const who = { bandId: 'b1', eventType: 'gig', actorId: 'ada', actorName: 'Ada Reyes' };
/** Ben comes off, Cleo goes on. */
const change = () =>
  saveLineupEdit(
    { ...who, eventId: 'e1', title: 'Harbor Night', date: '2099-01-06', time: '20:00', loadedIds: ['ada', 'ben'] } as never,
    [{ user_id: 'ada', status: 'confirmed' }, { user_id: 'cleo', status: 'pending' }] as never,
    null,
  );
const told = () => (db.tables.notifications ?? []).map((n) => `${n.user_id}: ${n.type}`).sort();
const BOTH = ['ben: event_update', 'cleo: event_invite'];
/** Another start of the app knows nothing of what was being sent. */
const closeApp = async () => {
  await new Promise((r) => setTimeout(r, 60));
  db.closed = false;
  for (const m of await getPendingMutations()) markAnswerSending(m.payload.requestId, false);
};
const openAgain = () => processSyncQueue(undefined, { force: true });
const closedInBetween = async () => {
  db.closed = true;
  void change();
  await vi.waitFor(() => expect(db.tables.event_members.map((m) => m.user_id)).toEqual(['ada', 'cleo']));
  await closeApp();
};

beforeEach(() => {
  localStorage.clear();
  db.closed = false;
  db.refused = false;
  db.tables = {
    events: [{ id: 'e1', band_id: 'b1', title: 'Harbor Night', event_date: '2099-01-06', start_time: '20:00:00', venue_name: 'Pier 9', status: 'confirmed', is_recurring: false }],
    event_members: [{ id: 'm-ada', event_id: 'e1', user_id: 'ada', status: 'confirmed' }, { id: 'm-ben', event_id: 'e1', user_id: 'ben', status: 'pending' }],
    band_members: ['ada', 'ben', 'cleo'].map((user_id) => ({ band_id: 'b1', user_id, is_active: true })),
    notifications: [],
  };
  setOfflineQueueUser('ada');
  setDeviceAccount('ada');
});
afterEach(() => {
  setOfflineQueueUser(null);
  __resetDeviceAccount();
});

describe('a lineup changed, and the app closed before anyone was told', () => {
  it('all well: they are told at once, and nothing waits', async () => {
    expect((await change()).error).toBeFalsy();
    expect(told()).toEqual(BOTH);
    expect(await getPendingMutations()).toEqual([]);
    await openAgain();
    expect(told()).toEqual(BOTH);
  });

  it('who is on and who is off hear it when it opens again, once', async () => {
    await closedInBetween();
    expect(told()).toEqual([]);
    await openAgain();
    expect(told()).toEqual(BOTH);
    expect(await getPendingMutations()).toEqual([]);
    await openAgain();
    expect(told()).toEqual(BOTH);
  });

  it.each<[string, () => void, string[]]>([
    ['the gig canceled since: nobody is invited to it', () => Object.assign(db.tables.events[0], { status: 'cancelled' }), ['ben: event_update']],
    ['the gig deleted since: nothing', () => (db.tables.events = []), []],
    ['the day gone by: nothing', () => Object.assign(db.tables.events[0], { event_date: '2020-01-06' }), []],
    ['she answered already: not asked again', () => (db.tables.event_members[1].status = 'confirmed'), ['ben: event_update']],
    ['he was put back: not told he is off', () => db.tables.event_members.push({ id: 'm2', event_id: 'e1', user_id: 'ben', status: 'confirmed' }), ['cleo: event_invite']],
  ])('%s', async (_what, meanwhile, expected) => {
    await closedInBetween();
    meanwhile();
    await openAgain();
    expect(told()).toEqual(expected);
    expect(await getPendingMutations()).toEqual([]);
  });

  it('while the app is at it, it is not counted among what waits, nor sent by a sync', async () => {
    const counts: number[] = [];
    const off = subscribeToSyncQueue((n) => counts.push(n));
    db.closed = true;
    void change();
    await vi.waitFor(() => expect(db.tables.event_members).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 60));
    db.closed = false;
    await openAgain();
    expect(told()).toEqual([]);
    expect(Math.max(0, ...counts)).toBe(0);
    off();
  });

  it('not written: said on the page, and still kept for the next opening', async () => {
    db.refused = true;
    expect((await change()).invitesFailed).toBe(true);
    db.refused = false;
    await closeApp();
    await openAgain();
    expect(told()).toEqual(BOTH);
  });
});

describe('a new gig', () => {
  const invite = { ...who, memberFees: {}, feeTbd: false };
  it('made, and the app closed before its lineup was asked: asked when it opens again', async () => {
    await lineupNotice('e1', 'Harbor Night').keep({ invite });
    await closeApp();
    await openAgain();
    expect(told()).toEqual(['ben: event_invite']);
  });
  const lineup = [{ user_id: 'ada', status: 'confirmed' }, { user_id: 'cleo', status: 'pending' }];
  it('closed before even its lineup was saved: saved and asked when it opens again', async () => {
    db.tables.event_members = [];
    await lineupNotice('e1', 'Harbor Night').keep({ invite, lineup });
    await closeApp();
    await openAgain();
    expect(db.tables.event_members.map((m) => `${m.user_id} ${m.status}`)).toEqual(['ada confirmed', 'cleo pending']);
    expect(told()).toEqual(['cleo: event_invite']);
  });
  it('a lineup there already, saved then or chosen since: left as it is', async () => {
    await lineupNotice('e1', 'Harbor Night').keep({ invite, lineup });
    await closeApp();
    await openAgain();
    expect(db.tables.event_members.map((m) => m.user_id)).toEqual(['ada', 'ben']);
    expect(told()).toEqual(['ben: event_invite']);
  });
  it('never made: nobody hears of it', async () => {
    await lineupNotice('e2', 'Never Made').keep({ invite: { ...invite, wholeBand: true } });
    await closeApp();
    await openAgain();
    expect(told()).toEqual([]);
    expect(await getPendingMutations()).toEqual([]);
  });
  it('asked now: nothing is left to ask', async () => {
    const notice = lineupNotice('e1', 'Harbor Night');
    await notice.keep({ invite });
    await notice.tell('invite', () => notifyEventMembersCreated('b1', 'e1', 'Harbor Night', '2099-01-06', '20:00', 'gig', 'ada', 'Ada Reyes', ['ben'], { once: true }));
    expect(await getPendingMutations()).toEqual([]);
    await openAgain();
    expect(told()).toEqual(['ben: event_invite']);
  });
});
