// @vitest-environment jsdom
// Final audit of the offline queue (12-22), H1: a band gig's create reached the server, its answer was
// lost, and the gig was edited while it waited. The edits were folded into the create, the create met
// its own gig, and the queue said "synced" with none of the edits written.
// H4: to-dos and songs added to a gig still waiting replaced the ones it was made with.
import { beforeEach, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const s = vi.hoisted(() => ({ t: {} as Record<string, Record<string, unknown>[]>, lose: [] as string[], refuse: [] as string[], left: [] as string[], invites: [] as unknown[] }));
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
  Object.assign(s, { t: {}, lose: [], refuse: [], left: [], invites: [] });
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

const todos = (titles: string[], originalIds: string[] = [], kept: { id: string; title: string }[] = []) => ({
  tasks: { drafts: [...kept, ...titles.map((title) => ({ title }))], originalIds, eventDate: '2027-01-23' },
});
const saved = () => (s.t.rehearsal_tasks ?? []).map((x) => x.title);
const songs = (...ids: string[]) => ids.map((song_id, position) => ({ song_id, position, set_number: 1 }));
const set = (ids: string[], more: object = {}) => ({ setlist: { bandId: BAND, name: 'Loft setlist', songs: songs(...ids), ...more } });
const played = () => (s.t.setlist_songs ?? []).map((x) => x.song_id);
const refused = async () => (await import('@/lib/liveOutbox')).readRefusedLiveOps('u1');

it('H4: to-dos added by a form that did not show the first ones: all are saved', async () => {
  await newGig(todos(['Rent PA', 'Book van']));
  await edit({}, todos(['Print setlists']));
  await edit({}, todos(['Call the venue']));
  await pass();
  expect(saved()).toEqual(['Rent PA', 'Book van', 'Print setlists', 'Call the venue']);
});

it('H4: a page opened on the waiting gig shows its to-dos; one renamed, one taken out, one added', async () => {
  const { listEventTasks } = await import('@/lib/services/eventTasks');
  await newGig({ tasks: { drafts: [{ title: 'Rent PA', clientId: 'c1', dueOffset: -2 }, { title: 'Book van', clientId: 'c2' }], originalIds: [], eventDate: '2027-01-23' } });
  const shown = (await listEventTasks(TEMP)).data;
  expect(shown.map((x) => [x.id, x.title, x.due_date])).toEqual([['c1', 'Rent PA', '2027-01-21'], ['c2', 'Book van', null]]);
  await edit({}, todos(['Print setlists'], ['c1', 'c2'], [{ id: 'c1', title: 'Rent the PA' }]));
  expect((await listEventTasks(TEMP)).data.map((x) => x.title)).toEqual(['Rent the PA', 'Print setlists']);
  await pass();
  expect((s.t.rehearsal_tasks ?? []).map((x) => [x.title, x.due_date])).toEqual([['Rent the PA', '2027-01-21'], ['Print setlists', null]]);
});

it('H4: songs added by a form that did not show the first ones go after them', async () => {
  await newGig(set(['a', 'b']));
  await edit({}, set(['b', 'c'], { loaded: { id: null, songs: [] } }));
  await pass();
  expect(played()).toEqual(['a', 'b', 'c']);
  expect(s.t.setlists).toHaveLength(1);
  expect(gig().setlist_id).toBe(s.t.setlists[0].id);
});

it('H4: a form that showed them: its list is the setlist, also when it is emptied', async () => {
  await newGig(set(['a', 'b'], { clientId: 'sl1' }));
  await edit({}, set(['c', 'a'], { loaded: { id: 'sl1', songs: songs('a', 'b') } }));
  await pass();
  expect(played()).toEqual(['c', 'a']);
});

it('H4: every song taken out while it waited: no setlist is made', async () => {
  await newGig(set(['a', 'b'], { clientId: 'sl1' }));
  await edit({}, set([], { cleared: true, loaded: { id: 'sl1', songs: songs('a', 'b') } }));
  await pass();
  expect(s.t.setlists ?? []).toEqual([]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('H4: closed in the middle of the first send: the setlist is there already, the change goes over it', async () => {
  await newGig(set(['a', 'b'], { clientId: 'sl1' }));
  const waiting = localStorage.getItem('bw:offline_queue:u1')!;
  await pass();
  expect(played()).toEqual(['a', 'b']);
  // The app was closed before the queue was written.
  localStorage.setItem('bw:offline_queue:u1', waiting);
  vi.resetModules();
  q = await import('../syncQueue');
  q.setOfflineQueueUser('u1');
  await edit({}, set(['b', 'c'], { loaded: { id: 'sl1', songs: songs('a', 'b') } }));
  await pass();
  expect(played()).toEqual(['b', 'c']);
  expect(await refused()).toEqual([]);
});

const leos = (fee: number, more: object = {}) => ({ lineup: [{ user_id: 'leo', fee }, { user_id: 'ann', fee: 90 }], lineupBase: ['leo', 'ann'], ...more });
const INVITE = { bandId: BAND, eventType: 'gig', actorId: 'u1', actorName: 'Sam' };
const kinds = async () => (await q.getPendingMutations()).map((m) => [m.type, m.payload.eventId ?? null, !!m.payload.extrasOnly]);

// Review of the fix (12-22): the first send had the edits in it, its answer was lost, and the next pass
// made them again over themselves.
it('edited, then the first send loses its answer: nothing is made twice, no change is called someone else’s', async () => {
  await newGig();
  await edit({ start_time: '21:00' }, leos(150));
  await q.enqueueMutation('update_event', { eventId: TEMP, updates: { start_time: '22:00' }, opened: { start_time: '21:00' } });
  s.lose = ['events.insert'];
  await pass();
  expect(gig().start_time).toBe('22:00');
  await pass();
  expect(gig().start_time).toBe('22:00');
  expect((s.t.event_members ?? []).find((m) => m.user_id === 'leo')?.fee).toBe(150);
  expect(await refused()).toEqual([]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it.each([true, false])('edited before and after a send with no answer: the later edit goes on it, also when that send never arrived: %s', async (arrived) => {
  await newGig({ invite: INVITE });
  await edit({ title: 'Loft early' });
  s.lose = ['events.insert'];
  await pass();
  if (!arrived) s.t = {};
  await edit({ start_time: '21:30' }, { lineup: [{ user_id: 'mia', fee: 120 }], lineupBase: ['leo', 'ann'] });
  await pass();
  expect(gig()).toMatchObject({ title: 'Loft early', start_time: '21:30' });
  expect(lineup()).toEqual(['mia']);
  expect(s.invites).toEqual([['mia']]);
  expect(await refused()).toEqual([]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it.each(['lost', 'refused'])('the invites wait for the edits in the next passes too: the signal lost, or the edit refused once: %s', async (stop) => {
  await landed({ invite: INVITE });
  await edit({ start_time: '21:30' }, { lineup: [{ user_id: 'ann', fee: 90 }, { user_id: 'mia', fee: 120 }], lineupBase: ['leo', 'ann'], invite: INVITE });
  if (stop === 'lost') s.lose = ['events.select'];
  else s.refuse = ['events.update'];
  await pass();
  expect(s.invites).toEqual([]);
  expect(await kinds()).toEqual([['update_event', GIG, false], ['update_event', GIG, true]]);
  s.refuse = [];
  await pass();
  expect(gig().start_time).toBe('21:30');
  expect(s.invites).toEqual([['ann', 'mia']]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('signed out while the edits of a landed gig go: what is left has the gig’s own id', async () => {
  await landed();
  await edit({ start_time: '21:30' });
  await edit({ title: 'Loft late' });
  const { supabase } = await import('@/lib/supabase');
  const from = supabase.from.bind(supabase);
  const spy = vi.spyOn(supabase, 'from').mockImplementation(((t: string) => {
    // The first edit is on its way.
    if (t === 'events' && (s.t.event_members ?? []).length > 0) q.setOfflineQueueUser(null);
    return from(t as never);
  }) as never);
  await pass();
  spy.mockRestore();
  q.setOfflineQueueUser('u1');
  expect((await kinds()).map((k) => k[1])).toContain(GIG);
  await pass();
  expect(gig()).toMatchObject({ start_time: '21:30', title: 'Loft late' });
  expect(await refused()).toEqual([]);
});

it('refused, then edited: the edit goes in the gig, so it can be what makes it pass', async () => {
  await newGig();
  s.refuse = ['events.insert'];
  await pass();
  await edit({ title: 'Loft early' });
  s.refuse = [];
  s.lose = ['events.select'];
  await pass();
  expect(gig().title).toBe('Loft early');
  expect(await q.getPendingMutations()).toEqual([]);
});

it('a waiting gig is shown with its edits: the lineup Edit opens on is the last one, before and after a try', async () => {
  await newGig();
  await edit({}, { lineup: [{ user_id: 'ann', fee: 90 }, { user_id: 'mia', fee: 120 }], lineupBase: ['leo', 'ann'] });
  const shown = async () => (await q.waitingGigs()).get(TEMP)?.payload.memberIds.map((m: Row) => m.user_id);
  expect(await shown()).toEqual(['ann', 'mia']);
  s.lose = ['events.insert'];
  await pass();
  expect(await shown()).toEqual(['ann', 'mia']);
  await edit({}, { lineup: [{ user_id: 'mia', fee: 120 }], lineupBase: ['ann', 'mia'] });
  expect(await shown()).toEqual(['mia']);
});

it('songs changed twice, the app closed after they were sent: the third list goes over the second', async () => {
  await newGig(set(['a'], { clientId: 'sl1' }));
  await edit({}, set(['a', 'b'], { loaded: { id: 'sl1', songs: songs('a') } }));
  const waiting = localStorage.getItem('bw:offline_queue:u1')!;
  await pass();
  localStorage.setItem('bw:offline_queue:u1', waiting);
  vi.resetModules();
  q = await import('../syncQueue');
  q.setOfflineQueueUser('u1');
  await edit({}, set(['a', 'b', 'c'], { loaded: { id: 'sl1', songs: songs('a', 'b') } }));
  await pass();
  expect(played()).toEqual(['a', 'b', 'c']);
  expect(await refused()).toEqual([]);
});

const fees = (requestId: string, expectedFee: number, fee: number, members: { user_id: string; expected: number; fee: number }[]) =>
  q.enqueueMutation('update_event', { eventId: TEMP, updates: { fee }, feeSave: { requestId, expectedFee, members } });
const pay = () => (s.t.event_members ?? []).map((m) => [m.user_id, m.fee]);
const reopen = async () => {
  vi.resetModules();
  q = await import('../syncQueue');
  q.setOfflineQueueUser('u1');
};
const KEY = 'bw:offline_queue:u1';
const stored = (): { payload: Row }[] => JSON.parse(localStorage.getItem(KEY) ?? '[]');

// Second review of the fix (12-22).
it.each(['never arrived', 'only the gig arrived', 'all arrived'])('fees changed for someone taken off after: the others get theirs (%s)', async (first) => {
  await newGig();
  s.lose = ['events.insert'];
  await pass();
  if (first === 'never arrived') s.t = {};
  if (first === 'all arrived') s.t.event_members = [{ event_id: GIG, user_id: 'leo', fee: 100 }, { event_id: GIG, user_id: 'ann', fee: 90 }];
  await fees('r1', 0, 250, [{ user_id: 'leo', expected: 100, fee: 150 }, { user_id: 'ann', expected: 90, fee: 100 }]);
  await edit({}, { lineup: [{ user_id: 'ann', fee: 100 }], lineupBase: ['leo', 'ann'], lineupOnlyNew: true });
  await pass();
  await pass();
  expect([gig().fee, pay()]).toEqual([250, [['ann', 100]]]);
  expect(await refused()).toEqual([]);
});

it('a fee typed on a waiting gig, the first answer lost: saved once, nobody blamed', async () => {
  await newGig();
  await fees('r1', 0, 240, [{ user_id: 'leo', expected: 100, fee: 150 }]);
  s.lose = ['events.insert'];
  await pass();
  await pass();
  expect([gig().fee, pay()]).toEqual([240, [['leo', 150], ['ann', 90]]]);
  expect(await refused()).toEqual([]);
});

it.each(['events.insert', 'event_members.upsert'])('queued by an older app, there already: two lost answers (%s) and its edit is still made', async (lost) => {
  await landed();
  localStorage.setItem(KEY, JSON.stringify(stored().map(({ payload: { sent: _sent, ...payload }, ...m }) => ({ ...m, payload }))));
  await reopen();
  await edit({ start_time: '21:30' });
  s.lose = [lost];
  await pass();
  await pass();
  expect(gig().start_time).toBe('21:30');
  expect(await q.getPendingMutations()).toEqual([]);
});

it('the lineup refused and the gig still there: it counts as sent, so a later edit is not lost with an answer', async () => {
  await newGig();
  s.refuse = ['event_members.insert', 'events.delete'];
  await pass();
  expect(gig()).toBeTruthy();
  s.refuse = [];
  await edit({ start_time: '21:30' });
  s.lose = ['events.insert'];
  await pass();
  await pass();
  expect(gig().start_time).toBe('21:30');
});

it('no room to note that it is being sent: it is not sent, and goes with its edits once there is', async () => {
  await newGig();
  await edit({ start_time: '21:30' });
  const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await pass();
  full.mockRestore();
  expect(s.t.events ?? []).toEqual([]);
  expect(await q.getPendingMutations()).toHaveLength(2);
  await pass();
  expect(gig().start_time).toBe('21:30');
});

it('another account signs in while it is being noted: not sent as theirs', async () => {
  await newGig();
  const original = localStorage.setItem.bind(localStorage);
  const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
    if (k === KEY && v.includes('"sent":true')) q.setOfflineQueueUser('u2');
    original(k, v);
  });
  await pass();
  spy.mockRestore();
  expect(s.t.events ?? []).toEqual([]);
});

it('given up, the app closed before that was stored, then edited: "Not saved" has the edit', async () => {
  await newGig();
  s.refuse = ['events.insert'];
  await pass();
  localStorage.setItem(KEY, JSON.stringify(stored().map((m) => ({ ...m, retryCount: q.MAX_RETRIES - 1 }))));
  const before = localStorage.getItem(KEY)!;
  await pass();
  expect(await refused()).toHaveLength(1);
  localStorage.setItem(KEY, before);
  await reopen();
  await edit({ title: 'Loft late' });
  await pass();
  expect(await refused()).toMatchObject([{ action: 'create', title: 'Loft late' }]);
});

// Third review.
it.each(['never arrived', 'only the gig arrived', 'queued by an older app'])('someone who left the band, taken off while it waited: the gig is made with the others (%s)', async (first) => {
  await newGig({ invite: INVITE });
  if (first === 'queued by an older app') {
    localStorage.setItem(KEY, JSON.stringify(stored().map(({ payload: { sent: _sent, ...payload }, ...m }) => ({ ...m, payload }))));
    await reopen();
  } else {
    s.lose = ['events.insert'];
    await pass();
    if (first === 'never arrived') s.t = {};
  }
  s.left = ['leo'];
  await edit({}, { lineup: [{ user_id: 'ann', fee: 90 }], lineupBase: ['leo', 'ann'], lineupOnlyNew: true });
  await pass();
  await pass();
  expect(gig()).toBeTruthy();
  expect(lineup()).toEqual(['ann']);
  expect(s.invites).toEqual([['ann']]);
  expect(await refused()).toEqual([]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('sent with no answer, then refused and not there: the edit that corrects it goes in it', async () => {
  await newGig();
  s.lose = ['events.insert'];
  await pass();
  s.t = {};
  s.refuse = ['events.insert'];
  await pass();
  await edit({ title: 'Loft late' });
  s.refuse = [];
  // Only an insert: the corrected values, not the first ones and then a change.
  s.lose = ['events.update'];
  await pass();
  expect(gig().title).toBe('Loft late');
  expect(await q.getPendingMutations()).toEqual([]);
});

// Last review before the release: sent whole, the app closed before the queue was written.
it('a to-do already on the server, renamed while its gig waited: the new name is saved, someone else’s on another stays', async () => {
  const [pa, van] = [{ clientId: 'task-pa', title: 'Rent PA' }, { clientId: 'task-van', title: 'Book van' }];
  await landed({ tasks: { drafts: [pa, van], originalIds: [], eventDate: '2027-01-23' } });
  s.t.rehearsal_tasks = [{ id: pa.clientId, title: 'Rent PA', is_completed: true }, { id: van.clientId, title: 'Book the big van' }];
  await edit({}, todos([], [pa.clientId, van.clientId], [{ id: pa.clientId, title: 'Rent PA and lights' }, { id: van.clientId, title: 'Book van' }]));
  await pass();
  expect(s.t.rehearsal_tasks.map((x) => [x.title, !!x.is_completed])).toEqual([['Rent PA and lights', true], ['Book the big van', false]]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('…and only what was changed here goes on it: who it was given to, Required and the note someone else added stay', async () => {
  const pa = { clientId: 'task-pa', title: 'Rent PA' };
  const van = { clientId: 'task-van', title: 'Book van' };
  await landed({ tasks: { drafts: [pa, van], originalIds: [], eventDate: '2027-01-23' } });
  const theirs = { assignee_ids: ['mia'], assigned_to: 'mia', required: true, notes: 'Ask Guitar Center' };
  s.t.rehearsal_tasks = [{ id: 'task-pa', title: 'Rent PA', ...theirs }, { id: 'task-van', title: 'Book the big van', notes: 'By Friday' }];
  // Two edits: the first one's change is still sent after the second.
  await edit({}, todos([], ['task-pa', 'task-van'], [{ id: 'task-pa', title: 'Rent PA and lights' }, { id: 'task-van', title: 'Book van' }]));
  await edit({}, { tasks: { drafts: [{ id: 'task-pa', title: 'Rent PA and lights' }, { id: 'task-van', title: 'Book van', assigneeIds: ['leo'] }], originalIds: ['task-pa', 'task-van'], eventDate: '2027-01-23' } });
  await pass();
  expect(s.t.rehearsal_tasks).toMatchObject([{ title: 'Rent PA and lights', ...theirs }, { title: 'Book the big van', assignee_ids: ['leo'], assigned_to: 'leo', notes: 'By Friday' }]);
});

it('a to-do made on the gig’s page with no signal keeps the date that was on screen, the gig moved meanwhile or not', async () => {
  s.t.events = [{ id: GIG, title: 'Loft', event_date: '2027-01-12', is_recurring: false }]; // was the 10th
  await q.enqueueMutation('update_event', {
    eventId: GIG, updates: {}, extrasOnly: true,
    extras: { tasks: { drafts: [{ title: 'Rent PA', clientId: '55555555-5555-4555-8555-555555555551', dueOffset: null, dueDate: '2027-01-09' }], originalIds: [], eventDate: '2027-01-10' } },
  });
  await pass();
  expect(s.t.rehearsal_tasks[0].due_date).toBe('2027-01-09');
});

// A to-do's day is a date, whatever happens to the gig while the change waits (review 12-22).
const lent = { title: 'Rent PA', clientId: 'c1' };
const shownDue = async (id = TEMP) => (await (await import('@/lib/services/eventTasks')).listEventTasks(id)).data.find((x) => x.title === 'Rent PA')?.due_date;
it.each([
  ['untouched, the gig moved', {}, '2027-01-22', '2027-01-30'],
  ['a day picked', { dueOffset: null, dueDate: '2027-01-15' }, '2027-01-15', '2027-01-23'],
  ['a day picked as an older version sent it', { dueOffset: undefined, dueDate: '2027-01-15' }, '2027-01-15', '2027-01-23'],
  ['a day picked, the gig moved', { dueOffset: null, dueDate: '2027-01-15' }, '2027-01-15', '2027-01-30'],
  ['no day any more', { dueOffset: null, dueDate: null }, null, '2027-01-23'],
  ['the day before again, the gig moved', { dueOffset: -1, dueDate: null }, '2027-01-29', '2027-01-30'],
])('a waiting gig, its to-do in Edit gig: %s', async (_name, day, want, eventDate) => {
  await newGig({ tasks: { drafts: [{ ...lent, dueOffset: -1, dueDate: null }], originalIds: [], eventDate: '2027-01-23' } });
  await edit({ event_date: eventDate }, { tasks: { drafts: [{ id: 'c1', title: 'Rent PA', ...day }], originalIds: ['c1'], eventDate } });
  expect(await shownDue()).toBe(want);
  await pass();
  expect(s.t.rehearsal_tasks.map((x) => x.due_date)).toEqual([want]);
});

it('a waiting gig moved on its page, then another to-do added: the first one keeps its date', async () => {
  await newGig({ tasks: { drafts: [{ ...lent, dueOffset: -1 }], originalIds: [], eventDate: '2027-01-23' } });
  await edit({ event_date: '2027-01-30' });
  await edit({}, { tasks: { drafts: [{ clientId: 'c2', title: 'Book van', dueOffset: null, dueDate: null }], originalIds: [], eventDate: '2027-01-30' } });
  expect(await shownDue()).toBe('2027-01-22');
  await pass();
  expect(s.t.rehearsal_tasks.map((x) => [x.title, x.due_date])).toEqual([['Rent PA', '2027-01-22'], ['Book van', null]]);
});

it('Edit gig with no signal, the gig moved by someone else meanwhile: the date is the one that was on screen', async () => {
  s.t.events = [{ id: GIG, title: 'Loft', event_date: '2027-01-30', start_time: '20:00', end_time: null, is_recurring: false }];
  s.t.rehearsal_tasks = [{ id: 'pa', event_id: GIG, title: 'Rent PA', due_date: null }];
  await q.enqueueMutation('update_event', {
    eventId: GIG, updates: { title: 'Loft party' }, opened: { title: 'Loft', event_date: '2027-01-23', start_time: '20:00', end_time: null },
    extras: { tasks: { drafts: [{ id: 'pa', title: 'Rent PA', dueOffset: -1, dueDate: null }], originalIds: ['pa'], eventDate: '2027-01-23' } },
  });
  await pass();
  expect(gig()).toMatchObject({ title: 'Loft party', event_date: '2027-01-30' });
  expect(s.t.rehearsal_tasks[0].due_date).toBe('2027-01-22');
});
