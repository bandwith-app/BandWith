// @vitest-environment jsdom
// The last review before the release (12-22): a service on the way of the queue turned "Failed to fetch"
// into a sentence for people, the queue took it for a refusal, and after five tries the to-dos were gone.
// Here the signal is lost at each request of each kind of queued change, in turn, with the real services:
// nothing is ever counted as refused, and once it is back everything ends as if it had never been lost.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_STAGE } from '@/lib/stagePlot';

type Row = Record<string, unknown>;
const s = vi.hoisted(() => ({
  t: {} as Record<string, Record<string, unknown>[]>, calls: [] as string[], cut: Infinity, answer: false, error: {} as Record<string, unknown>, slow: '', late: {} as Record<string, unknown>,
}));
vi.mock('@/lib/supabase', () => {
  const key: Record<string, string[]> = { event_members: ['event_id', 'user_id'], event_stage: ['event_id'], setlist_songs: ['setlist_id', 'song_id'] };
  const same = (t: string, a: Row, b: Row) => (key[t] ?? ['id']).every((k) => a[k] !== undefined && a[k] === b[k]);
  /** The signal is gone from request `cut` on, and nothing arrives; or (`answer`) only that one's answer is lost. */
  const lost = async <T,>(name: string, run: () => Promise<T>) => {
    const at = s.calls.push(name) - 1;
    const none = { data: null, error: { ...s.error }, status: 0 };
    // The server answers this one, always: it took too long.
    if (s.slow && name.startsWith(s.slow)) return { data: null, error: { ...s.late }, status: s.late.code ? 500 : 504 };
    if (!s.answer) return at >= s.cut ? none : run();
    const out = await run();
    return at === s.cut ? none : out;
  };
  let made = 0;
  const from = (t: string) => {
    const st: { op: string; v?: Row | Row[]; f: ((r: Row) => boolean)[]; one?: boolean; keep?: boolean } = { op: 'select', f: [] };
    const rows = () => (s.t[t] ??= []);
    const run = () => lost(`${t}.${st.op}`, async () => {
      const hit = () => rows().filter((r) => st.f.every((g) => g(r)));
      let data: Row[];
      if (st.op === 'insert' || st.op === 'upsert') {
        data = ([] as Row[]).concat(st.v as Row | Row[]);
        const was = (r: Row) => rows().find((x) => same(t, x, r));
        if (st.op === 'insert' && data.some(was)) return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "${t}_pkey"` } };
        data = data.map((r) => {
          const old = was(r);
          if (old && !st.keep) Object.assign(old, r);
          if (!old) rows().push(t in key ? { ...r } : { id: `made-${made++}`, ...r });
          return old ?? rows()[rows().length - 1];
        });
      } else {
        data = hit();
        if (st.op === 'update') data.forEach((r) => Object.assign(r, st.v));
        if (st.op === 'delete') s.t[t] = rows().filter((r) => !data.includes(r));
        // Its songs go with a setlist, as in the database.
        if (st.op === 'delete' && t === 'setlists') s.t.setlist_songs = (s.t.setlist_songs ?? []).filter((x) => !data.some((r) => r.id === x.setlist_id));
      }
      return { data: st.one ? (data[0] ?? null) : data, error: null, status: 200 };
    });
    const q: unknown = new Proxy({}, {
      get: (_x, p: string) => {
        if (p === 'then') return (a: (v: unknown) => unknown, b: (e: unknown) => unknown) => run().then(a, b);
        if (['insert', 'upsert', 'update'].includes(p)) return (v: Row, o?: { ignoreDuplicates?: boolean }) => { st.op = p; st.v = v; st.keep = o?.ignoreDuplicates; return q; };
        if (p === 'delete') return () => { st.op = p; return q; };
        if (p === 'eq') return (c: string, v: unknown) => { st.f.push((r) => r[c] === v); return q; };
        if (p === 'in') return (c: string, v: unknown[]) => { st.f.push((r) => v.includes(r[c])); return q; };
        if (p === 'single' || p === 'maybeSingle') return () => { st.one = true; return q; };
        return () => q;
      },
    });
    return q;
  };
  const rpc = (name: string, a: Row) => lost(name, async () => {
    const ok = (data: unknown) => ({ data, error: null, status: 200 });
    const lineup = () => (s.t.event_members ??= []);
    if (name === 'bw_save_event_lineup') {
      for (const r of a.p_rows as Row[]) {
        const was = lineup().find((x) => x.event_id === a.p_event_id && x.user_id === r.user_id);
        if (was) Object.assign(was, r);
        else lineup().push({ ...r, event_id: a.p_event_id });
      }
    }
    if (name === 'bw_event_member_money') return ok(lineup().filter((r) => (a.p_event_ids as string[]).includes(String(r.event_id))));
    if (name === 'bw_event_private') return ok((s.t.events ?? []).filter((e) => (a.p_event_ids as string[]).includes(String(e.id))).map((e) => ({ event_id: e.id, private: { fee: e.fee ?? 0 } })));
    if (name === 'bw_save_event_fees') {
      const { fee, members } = a.p_save as { fee?: number; members: Row[] };
      if (fee !== undefined) (s.t.events ?? []).forEach((e) => e.id === a.p_event_id && Object.assign(e, { fee }));
      members.forEach((m) => Object.assign(lineup().find((x) => x.user_id === m.user_id) ?? {}, { fee: m.fee }));
      return ok(1);
    }
    if (name === 'bw_save_setlist_songs') {
      s.t.setlist_songs = [...(s.t.setlist_songs ?? []).filter((x) => x.setlist_id !== a.p_setlist_id), ...(a.p_songs as Row[]).map((x) => ({ ...x, setlist_id: a.p_setlist_id }))];
      return ok({ previous: [] });
    }
    if (name === 'bw_answer_own_invite') {
      Object.assign(lineup().find((x) => x.event_id === a.p_event && x.user_id === 'u1') ?? {}, { status: a.p_status });
      return ok({ result: 'saved' });
    }
    return ok([]);
  });
  const me = { data: { user: { id: 'u1' } }, error: null };
  return {
    isDemoMode: false,
    getSafeUser: async () => me,
    supabase: {
      from, rpc,
      functions: { invoke: (name: string) => lost(name, async () => ({ data: {}, error: null })) },
      auth: {
        getUser: async () => me,
        getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});

const BAND = '22222222-2222-4222-8222-222222222222';
const GIG = '33333333-3333-4333-8333-333333333333';
const SET = '44444444-4444-4444-8444-444444444444';
const NEW = '55555555-5555-4555-8555-555555555555';
const TASK = '66666666-6666-4666-8666-666666666666';
const DAY = '2027-01-23';
const TEMP = 'offline_ev_1';
let q: typeof import('../syncQueue');

const songs = [{ song_id: 'a', position: 0, set_number: 1 }, { song_id: 'b', position: 1, set_number: 1 }];
const invite = { bandId: BAND, eventType: 'gig', actorId: 'u1', actorName: 'Sam' };
const stage = { bandId: BAND, payload: { stage: EMPTY_STAGE, createRider: true }, gig: { title: 'Loft', date: DAY, venue: 'The Loft' } };
const personal = { userId: 'u1', title: 'Solo', eventDate: DAY, startTime: '20:00', fee: 120 };
const onServer = () => {
  s.t.events = [{ id: GIG, band_id: BAND, title: 'Loft', event_date: DAY, start_time: '20:00', fee: 200, status: 'confirmed', setlist_id: SET, created_by: 'u1' }];
  s.t.event_members = ['u1', 'leo', 'ann'].map((user_id) => ({ id: `row-${user_id}`, event_id: GIG, user_id, fee: 100, status: 'confirmed' }));
  s.t.setlists = [{ id: SET, band_id: BAND, name: 'Loft setlist' }];
  s.t.setlist_songs = [{ ...songs[0], setlist_id: SET }];
  s.t.rehearsal_tasks = [{ id: TASK, event_id: GIG, title: 'Rent PA' }, { id: NEW, event_id: GIG, title: 'Book van' }];
};
const create = (more: object, extras?: object) => q.enqueueMutation('create_event', {
  eventData: { id: TEMP, _tempId: TEMP, band_id: BAND, title: 'Loft', event_date: DAY, start_time: '20:00', created_by: 'u1', ...more },
  memberIds: [{ id: 'leo', fee: 100 }, { id: 'ann', fee: 90 }], clientId: GIG, ...(extras ? { extras } : {}),
}, TEMP);

const kinds: Record<string, () => Promise<unknown>> = {
  'a new gig with everything': () => create({}, {
    setlist: { bandId: BAND, name: 'Loft setlist', clientId: NEW, songs },
    tasks: { drafts: [{ title: 'Print setlists', clientId: TASK }], originalIds: [], eventDate: DAY },
    stage: structuredClone(stage), invite,
  }),
  'a rehearsal with its subs': () => create({ event_type: 'rehearsal' }, { subs: { bandId: BAND, gigId: GIG, ids: ['sub'], date: DAY, time: '20:00' }, invite: { ...invite, eventType: 'rehearsal' } }),
  'an edit of everything': async () => {
    onServer();
    await q.enqueueMutation('update_event', {
      eventId: GIG, updates: { start_time: '21:30' }, opened: { start_time: '20:00' }, editedAs: 'gig',
      extras: {
        lineup: [{ user_id: 'u1' }, { user_id: 'leo' }, { user_id: 'mia', fee: 80, status: 'pending' }], lineupBase: ['u1', 'leo', 'ann'], lineupOnlyNew: true,
        lineupSheet: { title: 'Loft', symbol: '$', names: [] },
        setlist: { bandId: BAND, setlistId: SET, name: 'Loft setlist', songs, loaded: { id: SET, songs: [{ song_id: 'a', set_number: 1 }] } },
        tasks: { drafts: [{ id: TASK, title: 'Rent the PA', was: { title: 'Rent PA' } }, { title: 'Print setlists', clientId: '77777777-7777-4777-8777-777777777777' }], originalIds: [TASK, NEW], eventDate: DAY },
        stage: structuredClone(stage), invite: { ...invite, ids: ['mia'] }, removal: { ...invite, ids: [], noticeId: '88888888-8888-4888-8888-888888888888' },
      },
    });
  },
  'only the to-dos': async () => {
    onServer();
    await q.enqueueMutation('update_event', { eventId: GIG, updates: {}, extras: { tasks: { drafts: [{ id: TASK, title: 'Rent the PA', was: { title: 'Rent PA' } }], originalIds: [TASK, NEW], eventDate: DAY } } });
  },
  'a gig edited while it waits': async () => {
    await create({}, { tasks: { drafts: [{ title: 'Rent PA', clientId: TASK }], originalIds: [], eventDate: DAY }, invite });
    await q.enqueueMutation('update_event', {
      eventId: TEMP, updates: { start_time: '21:30' }, opened: { start_time: '20:00' },
      extras: { lineup: [{ user_id: 'ann', fee: 90 }], lineupBase: ['leo', 'ann'], tasks: { drafts: [{ id: TASK, title: 'Rent the PA' }], originalIds: [TASK], eventDate: DAY } },
    });
  },
  'the fees': async () => {
    onServer();
    await q.enqueueMutation('update_event', { eventId: GIG, updates: { fee: 300 }, feeSave: { requestId: 'r1', expectedFee: 200, members: [{ user_id: 'leo', expected: 100, fee: 150 }] } });
  },
  'a solo gig': () => q.enqueueMutation('create_event', { isPersonalGig: true, personalGigInput: personal, clientId: GIG, eventData: { id: TEMP, _tempId: TEMP } }, TEMP),
  'a solo gig, edited': async () => {
    s.t.events = [{ id: GIG, title: 'Solo', event_date: DAY, start_time: '20:00', created_by: 'u1' }];
    s.t.event_members = [{ event_id: GIG, user_id: 'u1', fee: 120, status: 'confirmed' }];
    await q.enqueueMutation('update_event', { eventId: GIG, updates: {}, isPersonalGig: true, personalGigInput: { ...personal, fee: 150 } });
  },
  'a gig deleted': async () => { onServer(); await q.enqueueMutation('delete_event', { eventId: GIG }); },
  'an answer to an invite': async () => {
    onServer();
    await q.enqueueMutation('rsvp', { eventId: GIG, membershipId: 'row-u1', status: 'declined', date: DAY, startTime: '20:00', requestId: 'q1', seenAt: null });
  },
  'a new song': () => q.enqueueMutation('create_song', { clientId: NEW, bandId: BAND, row: { id: NEW, band_id: BAND, title: 'Brooklyn Bridge Blues' } }),
  'a new setlist': () => q.enqueueMutation('create_setlist', { setlistId: SET, bandId: BAND, name: 'Set A', songs }),
  'a setlist changed': async () => { onServer(); await q.enqueueMutation('save_setlist', { setlistId: SET, bandId: BAND, name: 'Set A', songs }); },
};
const outages: Record<string, Row> = {
  'no signal': { message: 'TypeError: Failed to fetch', code: '', details: '', hint: '' },
  'no signal, as an iPhone says it': { message: 'TypeError: The network connection was lost.', code: '', details: '', hint: '' },
  // The phone's own words, in its language (WebKit passes them on).
  'no signal, as an iPhone in Italian says it': { message: 'TypeError: La connessione di rete è stata persa.', code: '', details: '', hint: '' },
  'the server can’t reach its database': { message: 'Could not query the database for the schema cache. Retrying.', code: 'PGRST002' },
};
const TIMED_OUT = { code: '57014', message: 'canceling statement due to statement timeout' };
/** Each answer that comes too late. supabase-js gives a page it can't read as { message: page }: no code, no status. */
const lates: Record<string, Row> = {
  'a change the server always times out on': TIMED_OUT,
  'a change a gateway always answers with its own page': { message: '<!DOCTYPE html><html><head><title>example.com | 504: Gateway time-out</title></head><body><h1>Gateway time-out</h1></body></html>' },
};

const pass = async (cut = Infinity) => { s.calls = []; s.cut = cut; await q.processSyncQueue(undefined, { force: true }); };
const start = async (kind: string) => {
  localStorage.clear();
  Object.assign(s, { t: {}, calls: [], cut: Infinity, answer: false, slow: '' });
  vi.resetModules();
  q = await import('../syncQueue');
  q.setOfflineQueueUser('u1');
  await kinds[kind]();
};
const server = () => Object.fromEntries(Object.entries(s.t).filter(([, rows]) => rows.length).sort().map(([t, rows]) => [t, rows.map(({ updated_at: _u, id, ...r }) => JSON.stringify({ ...r, ...(String(id).startsWith('made-') ? {} : { id }) }, Object.keys({ ...r, id }).sort())).sort()]));

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

describe.each(Object.keys(outages))('%s', (outage) => {
  it.each(Object.keys(kinds))('%s: lost at any request, it waits, then all of it is saved', async (kind) => {
    s.error = outages[outage];
    await start(kind);
    await pass();
    const steps = [...s.calls];
    const whole = server();
    expect(await q.getPendingMutations()).toEqual([]);
    expect(steps.length).toBeGreaterThan(0);

    const wrong: string[] = [];
    for (let i = 0; i < steps.length * 2; i++) {
      const cut = i % steps.length;
      const answer = i >= steps.length;
      const at = `${cut + 1}. ${steps[cut]}${answer ? ' (its answer)' : ''}`;
      await start(kind);
      s.answer = answer;
      await pass(cut);
      const { readRefusedLiveOps } = await import('@/lib/liveOutbox');
      const counted = (await q.getPendingMutations()).filter((m) => m.retryCount > 0).map((m) => m.lastError);
      if (counted.length) wrong.push(`${at}: counted as refused (${counted.join()})`);
      if (readRefusedLiveOps('u1').length) wrong.push(`${at}: given up`);
      await pass();
      if ((await q.getPendingMutations()).length) wrong.push(`${at}: still waiting`);
      if (JSON.stringify(server()) !== JSON.stringify(whole)) wrong.push(`${at}: not all saved`);
    }
    expect(wrong).toEqual([]);
  }, 30_000);
});

it('no answer is told by its shape, not by its words; what the server refused, or a fault of the app, is not one', async () => {
  const { isNoAnswer } = await import('../networkErrors');
  const { isTransientSyncError } = await import('../syncQueue');
  const none = ['A server with the specified hostname could not be found.', 'A data connection is not currently allowed.', 'An SSL error has occurred and a secure connection to the server cannot be made.', 'cancelled', 'Es konnte keine Verbindung zum Server hergestellt werden.'];
  for (const words of none) {
    const e = { message: `TypeError: ${words}`, code: '', details: '', hint: '' };
    expect([words, isNoAnswer(e), isTransientSyncError(e)]).toEqual([words, true, true]);
  }
  const answered = [
    { message: 'new row violates row-level security policy', code: '42501' },
    { message: 'TypeError: said by the server', code: 'P0001' },
    { message: 'Bad Request', code: '' },
    new TypeError("Cannot read properties of undefined (reading 'id')"),
  ];
  for (const e of answered) expect([e.message, isNoAnswer(e), isTransientSyncError(e)]).toEqual([e.message, false, false]);
});

it('a gateway’s own page (502, 503, 504, 52x) is an answer too late; a page that refuses, or a code of the server’s, is not', async () => {
  const { isAnsweredLate } = await import('../networkErrors');
  const { isTransientSyncError } = await import('../syncQueue');
  const page = (title: string) => `<html>\r\n<head><title>${title}</title></head>\r\n<body>Room 502, 11201 Brooklyn</body></html>`;
  const down = [page('502 Bad Gateway'), page('503 Service Temporarily Unavailable'), page('api.example.com | 522: Connection timed out'), 'error code: 502', `Failed to add event members: ${page('502 Bad Gateway')}`];
  for (const message of down) expect([message, isAnsweredLate({ message }), isTransientSyncError({ message })]).toEqual([message, true, true]);
  const refused = [{ message: page('403 Forbidden') }, { message: page('413 Request Entity Too Large') }, { message: 'error code: 1020' }, { message: page('502 Bad Gateway'), code: '42501' }, { message: 'The fee can’t be over 502' }];
  for (const e of refused) expect([e.message, isAnsweredLate(e), isTransientSyncError(e)]).toEqual([e.message, false, false]);
});

// What the person lost: about 43 minutes on a venue's Wi-Fi with no internet, or five quick "Try again".
it('five tries on a Wi-Fi with no internet: the to-dos still wait, and are saved after', async () => {
  s.error = outages['no signal'];
  await start('only the to-dos');
  await pass(1);
  for (let i = 0; i < 7; i++) await pass(0);
  expect(await q.getPendingMutations()).toHaveLength(1);
  await pass();
  expect(s.t.rehearsal_tasks.map((x) => x.title)).toEqual(['Rent the PA']);
});

it.each([0, 1, 2].flatMap((cut) => ['no signal', 'no signal, as an iPhone says it', 'no signal, as an iPhone in Italian says it'].map((said) => [cut, said] as const)))('to-dos saved online, the signal gone at request %i (%s) with the phone still saying online: they wait in the queue', async (cut, said) => {
  s.error = outages[said];
  await start('a gig deleted');
  await q.clearOfflineQueue('u1');
  const { saveTasksEdit } = await import('@/lib/services/eventEdits');
  Object.assign(s, { calls: [], cut });
  const drafts = [{ id: TASK, title: 'Rent the PA', was: { title: 'Rent PA' } }, { title: 'Print setlists' }];
  expect(await saveTasksEdit(GIG, drafts, DAY, [TASK, NEW], 'Loft')).toMatchObject({ offline: true });
  await pass();
  expect(s.t.rehearsal_tasks.map((x) => x.title)).toEqual(['Rent the PA', 'Print setlists']);
});

// The server answers, but the same change times out every time: that is no outage, and must not hold what is
// behind it for ever. As in the other outboxes: 10 tries over at least 15 minutes, then "Not saved".
describe.each(Object.keys(lates))('%s', (why) => {
  const MINUTE = 60_000;
  const refused = async () => (await import('@/lib/liveOutbox')).readRefusedLiveOps('u1');
  beforeEach(() => { s.late = lates[why]; vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-02T15:00:00Z') }); });
  afterEach(() => { vi.useRealTimers(); });
  const tries = async (n: number, every: number, cut = Infinity) => {
    for (let i = 0; i < n; i++) { await pass(cut); vi.setSystemTime(Date.now() + every); }
  };

  it('to-dos: what is behind goes at once, and they are kept in "Not saved" with their words', async () => {
    await start('an edit of everything');
    await kinds['a new song']();
    s.slow = 'rehearsal_tasks';
    await pass();
    expect(s.t.songs).toHaveLength(1);
    expect(await q.getPendingMutations()).toHaveLength(1);
    // Ten quick "Try again" are not enough.
    await tries(11, 1000);
    expect(await refused()).toEqual([]);
    vi.setSystemTime(Date.now() + 15 * MINUTE);
    await pass();
    expect(await q.getPendingMutations()).toEqual([]);
    expect((await refused()).map((o) => (o as { fields: string[] }).fields)).toEqual([['to-dos: Rent the PA, Print setlists', 'lineup, setlist or to-dos']]);
  });

  it('it clears after a few tries: saved, nothing in "Not saved"', async () => {
    await start('only the to-dos');
    s.slow = 'rehearsal_tasks';
    await tries(7, 5 * MINUTE);
    s.slow = '';
    await pass();
    expect(s.t.rehearsal_tasks.map((x) => x.title)).toEqual(['Rent the PA']);
    expect([await q.getPendingMutations(), await refused()]).toEqual([[], []]);
  });

  it.each(Object.keys(kinds))('%s: set aside in the end, never thrown away', async (kind) => {
    await start(kind);
    // One entry each: an edit goes in the gig that waits.
    const queued = 1;
    s.slow = kind === 'an answer to an invite' ? 'bw_answer' : kind === 'the fees' ? 'bw_save_event_fees' : kind.includes('song') ? 'songs' : kind.includes('new setlist') ? 'setlists' : kind.includes('setlist') ? 'bw_save_setlist' : (await q.getPendingMutations())[0].type === 'create_event' ? 'events.insert' : 'events';
    await tries(9, 2 * MINUTE);
    expect([(await q.getPendingMutations()).length, (await refused()).length]).toEqual([queued, 0]);
    await tries(2, 2 * MINUTE);
    // An answer to an invite has no place in "Not saved": it goes on waiting, and holds nothing.
    // Fees with no code from the server may be in: sent again with the same request id, for as long as it takes.
    const answer = kind === 'an answer to an invite' || (kind === 'the fees' && !s.late.code);
    expect([(await q.getPendingMutations()).length, (await refused()).length]).toEqual(answer ? [1, 0] : [0, 1]);
  });

  it.each(['a new gig with everything', 'a solo gig'])('%s that is on the server already: never "Not saved" (it would be typed again), and it holds nothing', async (kind) => {
    await start(kind);
    s.t.events = [{ id: GIG, title: 'Loft' }];
    await kinds['a new song']();
    s.slow = 'events.insert';
    await tries(12, 3 * MINUTE);
    expect([(await q.getPendingMutations()).map((m) => m.type), (await refused()).length, s.t.songs.length]).toEqual([['create_event'], 0, 1]);
    s.slow = '';
    await pass();
    expect(await q.getPendingMutations()).toEqual([]);
    expect(s.t.events).toHaveLength(1);
  });

  // Whatever the words of the refusal are (a gateway's "invalid response…" says neither late nor lost).
  it.each(['a new gig with everything', 'a solo gig'])('%s refused in words nobody knows: "Not saved" only when it is not on the server', async (kind) => {
    s.late = { message: 'An invalid response was received from the upstream server' };
    for (const there of [true, false]) {
      await start(kind);
      if (there) s.t.events = [{ id: GIG, title: 'Loft' }];
      s.slow = 'events.insert';
      await tries(12, 3 * MINUTE);
      expect([there, (await q.getPendingMutations()).length, (await refused()).length]).toEqual(there ? [true, 1, 0] : [false, 0, 1]);
    }
    await start(kind);
    s.t.events = [{ id: GIG, title: 'Loft' }];
    s.slow = 'events.insert';
    await tries(12, 3 * MINUTE);
    s.slow = '';
    await pass();
    expect([await q.getPendingMutations(), s.t.events.length]).toEqual([[], 1]);
  });

  it('two timeouts a day apart are not enough to give up', async () => {
    await start('only the to-dos');
    s.slow = 'rehearsal_tasks';
    await tries(4, 25 * 60 * MINUTE);
    expect([(await q.getPendingMutations()).length, (await refused()).length]).toEqual([1, 0]);
    await tries(1, 0);
    expect([(await q.getPendingMutations()).length, (await refused()).length]).toEqual([0, 1]);
  });

  it.each(Object.keys(kinds))('%s: no signal for three days is never counted', async (kind) => {
    s.error = outages['no signal'];
    await start(kind);
    // One entry each: an edit goes in the gig that waits.
    const queued = 1;
    await tries(36, 120 * MINUTE, 0);
    expect([(await q.getPendingMutations()).length, (await refused()).length]).toEqual([queued, 0]);
  });
});
