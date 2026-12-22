// @vitest-environment jsdom
// Train 5, review of the merge: two tabs and one waiting gig. The edit of a gig that landed, a card whose
// gig another tab sent, and a rehearsal whose gig went in before it. A small database, the browser's locks.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const s = vi.hoisted(() => ({ t: {} as Record<string, Record<string, unknown>[]>, lose: [] as string[], refuse: [] as string[], left: [] as string[], invites: [] as unknown[], hold: {} as Record<string, Promise<void> | undefined>, log: [] as string[] }));
vi.mock('@/lib/supabase', () => {
  const same = (t: string, a: Row, b: Row) => (t === 'event_members' ? a.event_id === b.event_id && a.user_id === b.user_id : t === 'setlist_songs' ? false : a.id === b.id);
  let clock = 0;
  const from = (t: string) => {
    const st: { op: string; v?: Row | Row[]; f: ((r: Row) => boolean)[]; one?: boolean } = { op: 'select', f: [] };
    const rows = () => (s.t[t] ??= []);
    const hit = () => rows().filter((r) => st.f.every((g) => g(r)));
    const run = async () => {
      const k = `${t}.${st.op}`;
      if (s.refuse.includes(k)) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
      let data: Row[] | null = null;
      let error: unknown = null;
      if (st.op === 'insert' || st.op === 'upsert') {
        const list = ([] as Row[]).concat(st.v as Row | Row[]);
        // 231: only members of the band.
        if (t === 'event_members' && list.some((r) => s.left.includes(String(r.user_id)))) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
        const dup = list.filter((r) => rows().some((x) => same(t, x, r)));
        if (dup.length && st.op === 'insert') error = { code: '23505', message: `duplicate key value violates unique constraint "${t}_pkey"` };
        else {
          list.filter((r) => !dup.includes(r)).forEach((r) => rows().push({ ...r, updated_at: `t${clock++}` }));
          data = list;
        }
      } else if (st.op === 'update') {
        data = hit();
        data.forEach((r) => Object.assign(r, st.v, { updated_at: `t${clock++}` }));
      } else if (st.op === 'delete') {
        data = hit();
        const gone = data;
        s.t[t] = rows().filter((r) => !gone.includes(r));
      } else data = hit();
      s.log.push(k); const h = s.hold[k]; if (h) { s.hold[k] = undefined; await h; }
      const i = s.lose.indexOf(k);
      if (i >= 0) {
        s.lose.splice(i, 1);
        return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
      }
      return { data: st.one && data ? (data[0] ?? null) : data, error };
    };
    const q: unknown = new Proxy({}, {
      get: (_x, p: string) => {
        if (p === 'then') return (a: (v: unknown) => unknown, b: (e: unknown) => unknown) => run().then(a, b);
        if (['insert', 'upsert', 'update'].includes(p)) return (v: Row) => { st.op = p; st.v = v; return q; };
        if (p === 'delete') return () => { st.op = p; return q; };
        if (p === 'eq') return (c: string, v: unknown) => { st.f.push((r) => r[c] === v); return q; };
        if (p === 'in') return (c: string, v: unknown[]) => { st.f.push((r) => v.includes(r[c])); return q; };
        if (p === 'single' || p === 'maybeSingle') return () => { st.one = true; return q; };
        return () => q;
      },
    });
    return q;
  };
  const me = { data: { user: { id: 'u1' } }, error: null };
  return {
    isDemoMode: false,
    getSafeUser: async () => me,
    supabase: {
      from,
      rpc: async (name: string, a: { p_event_id?: string; p_rows?: Row[] }) => {
        if (name === 'bw_save_event_lineup') {
          const rows = (s.t.event_members ??= []);
          for (const r of a.p_rows ?? []) {
            const was = rows.find((x) => x.event_id === a.p_event_id && x.user_id === r.user_id);
            if (was) Object.assign(was, r);
            else rows.push({ ...r, event_id: a.p_event_id });
          }
        }
        if (name === 'bw_save_event_fees') {
          // 282: only over the fees it was made on, each request once.
          const b = a as unknown as { p_event_id: string; p_request: string; p_save: { expected_fee?: number; fee?: number; members: { user_id: string; expected: number; fee: number }[] } };
          const done = (s.t.fee_saves ??= []);
          if (done.some((x) => x.id === b.p_request)) return { data: 2, error: null, status: 200 };
          const event = (s.t.events ?? []).find((x) => x.id === b.p_event_id);
          const row = (id: string) => (s.t.event_members ?? []).find((x) => x.event_id === b.p_event_id && x.user_id === id);
          const { expected_fee, fee, members } = b.p_save;
          if (!event || (expected_fee !== undefined && Number(event.fee ?? 0) !== expected_fee)) return { data: 0, error: null, status: 200 };
          if (members.some((x) => !row(x.user_id) || Number(row(x.user_id)!.fee ?? 0) !== x.expected)) return { data: 0, error: null, status: 200 };
          if (fee !== undefined) event.fee = fee;
          members.forEach((x) => Object.assign(row(x.user_id)!, { fee: x.fee }));
          done.push({ id: b.p_request });
          return { data: 1, error: null, status: 200 };
        }
        if (name === 'bw_save_setlist_songs') {
          const b = a as { p_setlist_id: string; p_songs: Row[]; p_expected?: { songs: Row[] } };
          const now = (s.t.setlist_songs ?? []).filter((x) => x.setlist_id === b.p_setlist_id);
          const key = (l: Row[]) => l.map((x) => `${x.song_id}/${x.set_number}`).join();
          if (b.p_expected && key(now) !== key(b.p_expected.songs)) {
            return { data: { conflict: true, current: { name: '', songs: now } }, error: null, status: 200 };
          }
          s.t.setlist_songs = [...(s.t.setlist_songs ?? []).filter((x) => !now.includes(x)), ...b.p_songs.map((x) => ({ ...x, setlist_id: b.p_setlist_id }))];
          return { data: { previous: now }, error: null, status: 200 };
        }
        return { data: [], error: null, status: 200 };
      },
      auth: {
        getUser: async () => me,
        getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});
vi.mock('../queuedInvite', () => ({
  sendQueuedInvite: async (eventId: string) => { s.invites.push((s.t.event_members ?? []).filter((m) => m.event_id === eventId).map((m) => m.user_id)); },
}));

/** The browser's lock manager, shared by the tabs of a test; `tab`: who asks. */
class Locks {
  held = new Map<string, { clientId: string; drop: (e: unknown) => void }>();
  waiting: { name: string; go: () => void }[] = [];
  tab = 'a';
  query = async () => ({ held: [...this.held].map(([name, h]) => ({ name, clientId: h.clientId })), pending: [] });
  request = (name: string, b: unknown, c?: unknown) => {
    const cb = (c ?? b) as (lock: unknown) => unknown;
    const o = (c ? b : {}) as { ifAvailable?: boolean; steal?: boolean; signal?: AbortSignal };
    const clientId = this.tab;
    return new Promise((resolve, reject) => {
      const run = () => {
        const mine = { clientId, drop: reject };
        this.held.set(name, mine);
        Promise.resolve(cb({ name })).then(resolve, reject).finally(() => {
          if (this.held.get(name) !== mine) return;
          this.held.delete(name);
          const i = this.waiting.findIndex((w) => w.name === name);
          if (i >= 0) this.waiting.splice(i, 1)[0].go();
        });
      };
      const now = this.held.get(name);
      if (!now) return run();
      if (o.steal) { now.drop(new DOMException('stolen', 'AbortError')); return run(); }
      if (o.ifAvailable) return void Promise.resolve(cb(null)).then(resolve, reject);
      const w = { name, go: run };
      this.waiting.push(w);
      o.signal?.addEventListener('abort', () => {
        const i = this.waiting.indexOf(w);
        if (i >= 0) { this.waiting.splice(i, 1); reject(new DOMException('aborted', 'AbortError')); }
      });
    });
  };
}

let locks: Locks;
const BAND = '22222222-2222-4222-8222-222222222222';
const GIG = '33333333-3333-4333-8333-333333333333';
const TEMP = 'offline_ev_1';
type Q = typeof import('../syncQueue');
const useLocks = (value: unknown) => Object.defineProperty(navigator, 'locks', { configurable: true, value });
const tab = async (name: string): Promise<Q> => { locks.tab = name; vi.resetModules(); const q = await import('../syncQueue'); q.setOfflineQueueUser('u1'); await q.getPendingMutations(); return q; };
const newGig = (q: Q, extras?: object) => q.enqueueMutation('create_event', {
  eventData: { id: TEMP, _tempId: TEMP, band_id: BAND, title: 'Loft', event_date: '2027-01-23', start_time: '20:00', created_by: 'u1' },
  memberIds: [{ id: 'leo', fee: 100 }, { id: 'ann', fee: 90 }], clientId: GIG, ...(extras ? { extras } : {}),
}, TEMP);
const edit = (q: Q, updates: Row, extras?: object) => q.enqueueMutation('update_event', {
  eventId: TEMP, updates, opened: { title: 'Loft', event_date: '2027-01-23', start_time: '20:00', end_time: null }, ...(extras ? { extras } : {}),
});
const gig = () => (s.t.events ?? []).find((e) => e.id === GIG) as Row;
beforeEach(() => { localStorage.clear(); Object.assign(s, { t: {}, lose: [], refuse: [], left: [], invites: [], hold: {}, log: [] }); locks = new Locks(); useLocks(locks); });
afterEach(() => { vi.restoreAllMocks(); useLocks(undefined); });

const notSaved = async () => (await import('@/lib/liveOutbox')).readRefusedLiveOps('u1');
/** The first send reaches the server, its answer is lost, and the gig is moved to 21:30 meanwhile. */
const landedThenEdited = async (q: Q) => {
  await newGig(q);
  s.lose = ['events.insert'];
  await q.processSyncQueue(undefined, { force: true });
  expect(gig().start_time).toBe('20:00');
  await edit(q, { start_time: '21:30' });
};
const stall = (k: string) => { let go = () => {}; s.log = []; s.hold[k] = new Promise<void>((r) => (go = r)); return () => go(); };
const asked = (k: string) => vi.waitFor(() => expect(s.log).toContain(k));
/** Two minutes behind a stuck tab: the next pass of `q` takes over. */
const twoMinutes = async (q: Q) => {
  const real = Date.now;
  let ms = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => real() + ms);
  for (ms of [0, 60_000]) expect((await q.processSyncQueue()).synced).toBe(0);
  ms = 120_500;
};

it.each([true, false])('a stuck tab’s answer comes after the other one took over: the edit left to send stays (locks: %s)', async (withLocks) => {
  if (!withLocks) useLocks(undefined);
  const b = await tab('b');
  await landedThenEdited(b);
  const go = stall('events.insert');
  const stalled = b.processSyncQueue();
  await asked('events.insert');
  const a = await tab('a');
  if (withLocks) await twoMinutes(a);
  s.lose = ['events.select']; // the signal goes while the edit is sent
  await a.processSyncQueue();
  expect((await a.getPendingMutations()).map((m) => m.type)).toEqual(['update_event']);
  go();
  await stalled;
  await a.processSyncQueue(undefined, { force: true });
  expect(gig().start_time).toBe('21:30');
  expect(await a.getPendingMutations()).toEqual([]);
});

it('a stuck tab’s answer comes while the other one sends the edit', async () => {
  const b = await tab('b');
  await landedThenEdited(b);
  const go = stall('events.insert');
  const stalled = b.processSyncQueue();
  await asked('events.insert');
  const a = await tab('a');
  await twoMinutes(a);
  const goOn = stall('events.select');
  s.lose = ['events.select'];
  const second = a.processSyncQueue();
  await asked('events.select');
  go();
  await stalled;
  goOn();
  await second;
  await a.processSyncQueue(undefined, { force: true });
  expect(gig().start_time).toBe('21:30');
});

/** Tab a made the gig and still shows its card; tab b sent it. */
const sentByOther = async () => {
  const a = await tab('a');
  await newGig(a);
  const b = await tab('b');
  await b.processSyncQueue();
  expect(gig().title).toBe('Loft');
  locks.tab = 'a';
  return a;
};

it('a gig another tab sent, edited on its old card: the edit is saved', async () => {
  const a = await sentByOther();
  await edit(a, { start_time: '21:30' });
  // Kept with its real id: nobody knows the other one after a restart.
  expect((await a.getPendingMutations())[0].payload.eventId).toBe(GIG);
  await a.processSyncQueue(undefined, { force: true });
  expect(gig().start_time).toBe('21:30');
  expect(await notSaved()).toEqual([]);
  expect(await a.waitingGigExtras(TEMP)).toMatchObject({ realId: GIG });
});

it('a fee changed twice on that old card: the second is made on the first', async () => {
  const a = await sentByOther();
  await edit(a, { fee: 1200 });
  expect((await a.waitingFees(TEMP))?.gig).toBe(1200);
  expect((await a.waitingFees(GIG))?.gig).toBe(1200);
});

it('a gig another tab gave up, edited on its old card: the edit is in "Not saved", never lost', async () => {
  const a = await tab('a');
  await newGig(a);
  s.refuse = ['events.insert'];
  const b = await tab('b');
  for (let i = 0; i < 6; i++) await b.processSyncQueue(undefined, { force: true });
  expect(await b.getPendingMutations()).toEqual([]);
  s.refuse = [];
  locks.tab = 'a';
  await edit(a, { start_time: '21:30' });
  for (let i = 0; i < 6; i++) await a.processSyncQueue(undefined, { force: true });
  expect(await a.getPendingMutations()).toEqual([]);
  expect(JSON.stringify(await notSaved())).toContain('start time: 9:30 PM');
});

const RUN = '44444444-4444-4444-8444-444444444444';
const rehearsal = (q: Q) => q.enqueueMutation('create_event', {
  eventData: { id: 'offline_ev_2', _tempId: 'offline_ev_2', band_id: BAND, event_type: 'rehearsal', title: 'Run', event_date: '2027-01-20', for_event_id: TEMP, created_by: 'u1' }, memberIds: [], clientId: RUN,
}, 'offline_ev_2');
const run = () => (s.t.events ?? []).find((e) => e.id === RUN);

it('a rehearsal for a waiting gig: the gig goes in, the signal goes, the app is reopened: it keeps its gig', async () => {
  const q = await tab('a');
  await newGig(q);
  await rehearsal(q);
  // The second insert never gets there.
  const push = s.log.push.bind(s.log);
  let inserts = 0;
  s.log.push = (k: string) => {
    if (k === 'events.insert' && ++inserts === 2) { s.lose.push(k); s.t.events = s.t.events.filter((e) => e.id !== RUN); }
    return push(k);
  };
  await q.processSyncQueue();
  expect([gig()?.title, run()]).toEqual(['Loft', undefined]);
  const again = await tab('a');
  await again.processSyncQueue(undefined, { force: true });
  expect(run()?.for_event_id).toBe(GIG);
});

it('only the gig is refused for now: its rehearsal waits for it', async () => {
  const q = await tab('a');
  await newGig(q);
  await rehearsal(q);
  s.refuse = ['events.insert'];
  const log = s.log;
  await q.processSyncQueue(undefined, { force: true });
  s.refuse = [];
  expect(log.filter((k) => k === 'events.insert')).toEqual([]);
  expect((await q.getPendingMutations()).map((m) => m.retryCount)).toEqual([1, 0]);
  await q.processSyncQueue(undefined, { force: true });
  expect(run()?.for_event_id).toBe(GIG);
});

it('a rehearsal made on the old card of a gig another tab sent keeps its gig', async () => {
  const a = await sentByOther();
  await rehearsal(a);
  await a.processSyncQueue(undefined, { force: true });
  expect(run()?.for_event_id).toBe(GIG);
});

it('"Send now" while another tab sends for long: what waited for its next try goes too, after', async () => {
  const b = await tab('b');
  await newGig(b);
  const go = stall('events.insert');
  const sending = b.processSyncQueue();
  await asked('events.insert');
  const a = await tab('a');
  const events: unknown[] = [];
  const on = (e: Event) => events.push((e as CustomEvent).detail);
  window.addEventListener('bw:sync-now', on);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const pass = a.processSyncQueue(undefined, { force: true, waitMs: 10 });
    await vi.advanceTimersByTimeAsync(50);
    await pass;
    await a.processSyncQueue();
    await vi.advanceTimersByTimeAsync(6000);
    expect(events).toEqual([{ force: true }]);
  } finally {
    vi.useRealTimers();
    window.removeEventListener('bw:sync-now', on);
    go();
    await sending;
  }
});

it('the same refused setlist filed by two tabs is in "Not saved" once; another version of it is not lost', async () => {
  const { keepRefused } = await import('@/lib/liveOutbox');
  const op = (name: string) => ({ kind: 'repertoire' as const, what: 'setlist' as const, bandId: BAND, itemId: 'l1', title: name, words: name, mutation: { type: 'save_setlist' as const, payload: { id: 'l1', name } } });
  expect([op('Friday'), op('Friday'), op('Saturday')].map((o) => keepRefused('u1', o, 'refused'))).toEqual([true, true, true]);
  expect((await notSaved()).map((o) => (o as { title?: string }).title)).toEqual(['Friday', 'Saturday']);
});
