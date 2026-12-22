// @vitest-environment jsdom
// Final audit of the offline queue (12-22), H1: a band gig's create reached the server, its answer was
// lost, and the gig was edited while it waited. The edits were folded into the create, the create met
// its own gig, and the queue said "synced" with none of the edits written.
import { beforeEach, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const s = vi.hoisted(() => ({ t: {} as Record<string, Record<string, unknown>[]>, lose: [] as string[], refuse: [] as string[], invites: [] as unknown[] }));
vi.mock('@/lib/supabase', () => {
  const same = (t: string, a: Row, b: Row) => (t === 'event_members' ? a.event_id === b.event_id && a.user_id === b.user_id : a.id === b.id);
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

const BAND = '22222222-2222-4222-8222-222222222222';
const GIG = '33333333-3333-4333-8333-333333333333';
const TEMP = 'offline_ev_1';
let q: typeof import('../syncQueue');

const newGig = (extras?: object) => q.enqueueMutation('create_event', {
  eventData: { id: TEMP, _tempId: TEMP, band_id: BAND, title: 'Loft', event_date: '2027-01-23', start_time: '20:00', notes: 'Load in from the alley', created_by: 'u1' },
  memberIds: [{ id: 'leo', fee: 100 }, { id: 'ann', fee: 90 }], clientId: GIG, ...(extras ? { extras } : {}),
}, TEMP);
const edit = (updates: Row, extras?: object) => q.enqueueMutation('update_event', {
  eventId: TEMP, updates, opened: { title: 'Loft', event_date: '2027-01-23', start_time: '20:00', end_time: null }, ...(extras ? { extras } : {}),
});
const pass = () => q.processSyncQueue(undefined, { force: true });
const lineup = () => (s.t.event_members ?? []).map((m) => m.user_id).sort();
const gig = () => (s.t.events ?? []).find((e) => e.id === GIG) as Row;

beforeEach(async () => {
  localStorage.clear();
  Object.assign(s, { t: {}, lose: [], refuse: [], invites: [] });
  vi.resetModules();
  q = await import('../syncQueue');
  q.setOfflineQueueUser('u1');
});

const landed = async (extras?: object) => {
  await newGig(extras);
  s.lose = ['events.insert'];
  await pass();
  expect(gig().title).toBe('Loft');
};

it('the time, the title and the lineup edited while it waited are saved', async () => {
  await landed();
  await edit({ start_time: '21:30', title: 'Loft late' });
  await edit({}, { lineup: [{ user_id: 'ann', fee: 90 }, { user_id: 'mia', fee: 120, status: 'pending' }], lineupBase: ['leo', 'ann'] });
  const r = await pass();
  expect(gig()).toMatchObject({ start_time: '21:30', title: 'Loft late', notes: 'Load in from the alley' });
  expect(lineup()).toEqual(['ann', 'mia']);
  expect(r.failed).toBe(0);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('someone else moved the landed gig meanwhile: their time stays, mine is in "Not saved", the rest goes in', async () => {
  await landed();
  Object.assign(gig(), { start_time: '19:00', updated_at: 'theirs' });
  await edit({ start_time: '21:30', title: 'Loft late' });
  const r = await pass();
  expect(gig()).toMatchObject({ start_time: '19:00', title: 'Loft late' });
  expect(r.droppedMutations.map((d) => d.changed)).toEqual(['row']);
  const { readRefusedLiveOps } = await import('@/lib/liveOutbox');
  expect(readRefusedLiveOps('u1')).toHaveLength(1);
});

it('the invites go last, to the lineup as edited', async () => {
  await landed({ invite: { bandId: BAND, eventType: 'gig', actorId: 'u1', actorName: 'Sam' } });
  await edit({}, { lineup: [{ user_id: 'mia', fee: 120 }], lineupBase: ['leo', 'ann'] });
  await pass();
  expect(s.invites).toEqual([['mia']]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('the answer to the second send lost too: the edits are still there for the third', async () => {
  await landed();
  await edit({ start_time: '21:30' });
  s.lose = ['events.insert'];
  await pass();
  expect(await q.getPendingMutations()).toHaveLength(2);
  await pass();
  expect(gig().start_time).toBe('21:30');
  expect(await q.getPendingMutations()).toEqual([]);
});

it('the signal lost between the gig and its edit: the edit and the invites wait, then go once', async () => {
  await landed({ invite: { bandId: BAND, eventType: 'gig', actorId: 'u1', actorName: 'Sam' } });
  await edit({ start_time: '21:30' });
  s.lose = ['events.select'];
  await pass();
  expect(s.invites).toEqual([]);
  expect((await q.getPendingMutations()).map((m) => m.type)).toEqual(['update_event', 'update_event']);
  await pass();
  expect(gig().start_time).toBe('21:30');
  expect(s.invites).toHaveLength(1);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('never landed: one gig is made, with the edits in it', async () => {
  await newGig();
  await edit({ start_time: '21:30' }, { lineup: [{ user_id: 'mia', fee: 120 }], lineupBase: ['leo', 'ann'] });
  await pass();
  expect(gig().start_time).toBe('21:30');
  expect(lineup()).toEqual(['mia']);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('refused for good: one entry given up, with the edits in it, and nothing left behind', async () => {
  await newGig();
  await edit({ start_time: '21:30' });
  s.refuse = ['events.insert'];
  let last = await pass();
  for (let i = 1; i < q.MAX_RETRIES; i++) last = await pass();
  expect(last.droppedMutations).toHaveLength(1);
  expect(last.droppedMutations[0].mutation.payload.eventData.start_time).toBe('21:30');
  expect(await q.getPendingMutations()).toEqual([]);
});
