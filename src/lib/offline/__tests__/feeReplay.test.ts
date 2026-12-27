// @vitest-environment jsdom
// 12-20 #118(b): an offline fee edit replays through bw_save_event_fees (282), over the
// fees it was made on. Another admin changed one meanwhile: the whole entry is refused
// ("Not saved", with why), nothing of it is written. Sent again after a lost reply it
// carries the same id: the database (here a stand-in of 282) writes nothing twice.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: [] as Array<{ name: string; args: any }>,
  /** What the server says instead of doing it (once each); `lostAfter`: saved, but the reply is lost. */
  answers: [] as Array<{ data?: unknown; error?: unknown; status?: number; lostAfter?: boolean }>,
  db: { fee: 1000 as number | null, payment_status: 'pending', internal_notes: '', members: {} as Record<string, number>, saved: new Set<string>() },
  updateEvent: vi.fn(),
  replayExtras: vi.fn(),
}));

vi.mock('@/lib/offline/eventExtras', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/eventExtras')>()),
  replayEventExtras: (...a: unknown[]) => mocks.replayExtras(...a),
}));

vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => {
      const q: any = new Proxy({}, { get: (_t, p) => (p === 'then' ? (r: any) => Promise.resolve({ data: [], error: null }).then(r) : () => q) });
      return q;
    },
    rpc: async (name: string, args: unknown) => {
      // The notes of the gig as it is now: read before the price's reason goes in them.
      if (name === 'bw_event_private') {
        return { data: (args as { p_event_ids: string[] }).p_event_ids.map((event_id) => ({ event_id, private: { internal_notes: mocks.db.internal_notes } })), error: null };
      }
      mocks.rpc.push({ name, args });
      if (name !== 'bw_save_event_fees') return { data: 1, error: null };
      const a = args as any;
      const said = mocks.answers.shift();
      const { db } = mocks;
      const run = () => {
        if (db.saved.has(a.p_request)) return 2;
        const { expected_fee, members, ...values } = a.p_save;
        if (expected_fee !== undefined && (db.fee ?? 0) !== (expected_fee ?? 0)) return 0;
        if (members.some((m: any) => !(m.user_id in db.members) || db.members[m.user_id] !== m.expected)) return 0;
        Object.assign(db, values);
        members.forEach((m: any) => { if (m.user_id in db.members) db.members[m.user_id] = m.fee; });
        db.saved.add(a.p_request);
        return 1;
      };
      if (said?.lostAfter) {
        run();
        return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
      }
      return said ?? { data: run(), error: null, status: 200 };
    },
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: vi.fn(),
  updateEvent: (...a: unknown[]) => mocks.updateEvent(...a),
  deleteEvent: vi.fn(),
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
}));
vi.mock('@/lib/services/songs', () => ({ createSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), updateSetlist: vi.fn() }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => crypto.randomUUID() }));
vi.mock('@/lib/services/eventTasks', () => ({ syncEventTasks: vi.fn(async () => ({ error: null })), withTaskClientIds: (d: unknown) => d }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));
vi.mock('@/lib/services/notifications', () => ({ notifyEventMembersCreated: vi.fn(), notifyEventMembersRemoved: vi.fn() }));

let q: typeof import('@/lib/offline/syncQueue');
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  mocks.rpc.length = 0;
  mocks.answers.length = 0;
  Object.assign(mocks.db, { fee: 1000, payment_status: 'pending', internal_notes: '', members: { marta: 300, leo: 200 }, saved: new Set() });
  mocks.replayExtras.mockReset();
  mocks.replayExtras.mockResolvedValue([]);
  mocks.updateEvent.mockReset();
  mocks.updateEvent.mockResolvedValue({ data: {}, error: null });
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('u1');
});

const feeCalls = () => mocks.rpc.filter((c) => c.name === 'bw_save_event_fees');
const REQ = '11111111-1111-4111-8111-111111111111';
const members = [{ user_id: 'marta', expected: 300, fee: 300, name: 'Marta Ruiz' }, { user_id: 'leo', expected: 200, fee: 250, name: 'Leo Park' }];
/** What the fee sheet queues: the gig from $1,000 to $1,050, Leo from $200 to $250. */
const edit = (over: Record<string, unknown> = {}) => ({
  eventId: 'e1',
  updates: { fee: 1050, payment_status: 'pending', internal_notes: 'Fee vs quote: mine', _isPendingSync: true },
  feeSave: { requestId: REQ, expectedFee: 1000, members, symbol: '$' },
  ...over,
});
const GATEWAY = { data: null, error: { message: '<html><h1>502 Bad Gateway</h1></html>' }, status: 502 };
const SERVER_ERROR = { data: null, error: { message: 'boom', code: 'P0001' }, status: 400 };

describe('offline fee edit replay (bw_save_event_fees)', () => {
  it('goes as one checked save, nothing else written', async () => {
    await q.enqueueMutation('update_event', edit());
    const res = await q.processSyncQueue();
    expect(res).toMatchObject({ synced: 1, dropped: 0 });
    expect(feeCalls()).toEqual([{
      name: 'bw_save_event_fees',
      args: {
        p_event_id: 'e1', p_request: REQ,
        p_save: {
          expected_fee: 1000, fee: 1050, payment_status: 'pending', internal_notes: 'Fee vs quote: mine',
          members: [{ user_id: 'marta', expected: 300, fee: 300 }, { user_id: 'leo', expected: 200, fee: 250 }],
        },
      },
    }]);
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    expect(mocks.replayExtras).not.toHaveBeenCalled();
    expect(mocks.db).toMatchObject({ fee: 1050, members: { marta: 300, leo: 250 } });
  });

  it.each([
    ['the gig’s fee', () => { mocks.db.fee = 1200; }],
    ['a musician’s fee (gap a)', () => { mocks.db.members.leo = 260; }],
  ])('%s changed elsewhere: the whole entry is refused once, with why and what was typed', async (_what, change) => {
    change();
    const before = JSON.stringify(mocks.db);
    await q.enqueueMutation('update_event', edit());
    await q.enqueueMutation('update_event', { eventId: 'e2', updates: { title: 'x', _isPendingSync: true } });
    const res = await q.processSyncQueue();
    expect(JSON.stringify(mocks.db)).toBe(before);
    expect(mocks.updateEvent).not.toHaveBeenCalledWith('e1', expect.anything());
    expect(res.droppedMutations).toHaveLength(1);
    expect(res.droppedMutations[0]).toMatchObject({ reason: 'refused', changed: 'fee', error: 'Changed elsewhere. Reload to see the latest.' });
    expect((res.droppedMutations[0].mutation.payload as any).feeSave.members).toEqual(members);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('M1: saved, the reply lost, then someone else changes it all: sent again, nothing of theirs is undone', async () => {
    mocks.answers.push({ lostAfter: true });
    await q.enqueueMutation('update_event', edit());
    await q.processSyncQueue();
    expect(await q.getPendingMutations()).toHaveLength(1);
    Object.assign(mocks.db, { fee: 1500, payment_status: 'paid', internal_notes: 'theirs' });
    mocks.db.members.leo = 400;
    const res = await q.processSyncQueue();
    expect(res).toMatchObject({ synced: 1, dropped: 0 });
    expect(mocks.db).toMatchObject({ fee: 1500, payment_status: 'paid', internal_notes: 'theirs', members: { leo: 400 } });
    expect(mocks.updateEvent).not.toHaveBeenCalled();
  });

  it('M1: the app is closed before the pass is stored: the next start does the same', async () => {
    let reached: () => void = () => {};
    const atExtras = new Promise<void>((r) => (reached = r));
    mocks.replayExtras.mockImplementationOnce(() => { reached(); return new Promise(() => {}); });
    await q.enqueueMutation('update_event', edit({ extras: { lineup: [], lineupBase: [], lineupOnlyNew: true } }));
    void q.processSyncQueue();
    await atExtras;
    mocks.db.fee = 1500;
    mocks.db.members.leo = 400;

    vi.resetModules();
    q = await import('@/lib/offline/syncQueue');
    q.setOfflineQueueUser('u1');
    const res = await q.processSyncQueue();
    expect(res).toMatchObject({ synced: 1, dropped: 0 });
    expect(mocks.db).toMatchObject({ fee: 1500, members: { leo: 400 } });
    expect(mocks.updateEvent).not.toHaveBeenCalled();
  });

  it('L3: a gateway that never lets it through does not use up its tries: still waiting, then saved', async () => {
    await q.enqueueMutation('update_event', edit());
    for (let i = 0; i < q.MAX_RETRIES + 2; i++) {
      mocks.answers.push(GATEWAY);
      expect((await q.processSyncQueue(undefined, { force: true })).dropped).toBe(0);
    }
    const [left] = await q.getPendingMutations();
    expect(left.retryCount).toBe(0);
    expect((await q.processSyncQueue()).synced).toBe(1);
    expect(mocks.db.fee).toBe(1050);
  });

  it('a failed fee holds the later edits of that gig, now and in its backoff, not other gigs', async () => {
    mocks.answers.push(SERVER_ERROR);
    await q.enqueueMutation('update_event', edit());
    await q.enqueueMutation('update_event', edit({ feeSave: { requestId: 'second', expectedFee: 1050, members: [] } }));
    await q.enqueueMutation('update_event', { eventId: 'e2', updates: { title: 'other', _isPendingSync: true } });
    await q.processSyncQueue();
    await q.processSyncQueue();
    expect(feeCalls()).toHaveLength(1);
    expect(mocks.updateEvent.mock.calls).toEqual([['e2', { title: 'other' }]]);
    expect(await q.getPendingMutations()).toHaveLength(2);
  });

  it('given up after the 5th refusal: dropped as max_retries, then the held edits of the gig run', async () => {
    await q.enqueueMutation('update_event', edit());
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { title: 'held', _isPendingSync: true } });
    for (let i = 1; i < q.MAX_RETRIES; i++) {
      mocks.answers.push(SERVER_ERROR);
      expect((await q.processSyncQueue(undefined, { force: true })).dropped).toBe(0);
    }
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    mocks.answers.push(SERVER_ERROR);
    const last = await q.processSyncQueue(undefined, { force: true });
    expect(last.droppedMutations.map((d) => [d.reason, d.changed])).toEqual([['max_retries', undefined]]);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { title: 'held' });
  });

  it('the lineup sheet: the fee first, then who was added or taken off; a retry of that part never sends the fee again', async () => {
    const extras = { lineup: [{ user_id: 'leo', fee: 250 }, { user_id: 'sam', role: 'Drums', fee: 180 }], lineupBase: ['leo'], lineupOnlyNew: true };
    mocks.replayExtras.mockResolvedValueOnce(Object.assign(['lineup'], { error: { message: 'boom', code: 'P0001' } }));
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: {}, extrasOnly: true, extras, feeSave: { requestId: REQ, members: [members[1]] } });
    await q.processSyncQueue();
    expect(mocks.db.members.leo).toBe(250);
    mocks.db.members.leo = 400;
    await q.processSyncQueue(undefined, { force: true });
    expect(mocks.db.members.leo).toBe(400);
    expect(mocks.replayExtras).toHaveBeenLastCalledWith('e1', extras, 'u1');
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('an update queued by another card, fee or not, replays as it always did', async () => {
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true } });
    await q.processSyncQueue();
    expect(feeCalls()).toHaveLength(0);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { fee: 900 });
  });

  it('two offline edits of the same gig: the second replaces what the first leaves', async () => {
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    const { saveEventFees } = await import('@/lib/services/eventEdits');
    await saveEventFees('e1', { fee: 1050 }, 'Wedding', { expectedFee: 1000, members });
    // The sheet again, starting from Leo's $250 (useWaitingFees), now Marta to $320.
    await saveEventFees('e1', { fee: 1070 }, 'Wedding', { expectedFee: 1050, members: [{ user_id: 'marta', expected: 300, fee: 320 }, { user_id: 'leo', expected: 250, fee: 250 }] });
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    expect(await q.processSyncQueue()).toMatchObject({ synced: 2, dropped: 0 });
    expect(mocks.db).toMatchObject({ fee: 1070, members: { marta: 320, leo: 250 } });
  });

  it('review M1: refused in any pass (sign-out has no screen behind it), it is in "Not saved" already, once', async () => {
    const { readRefusedLiveOps } = await import('@/lib/liveOutbox');
    mocks.db.fee = 1200;
    await q.enqueueMutation('update_event', edit({ feeSave: { ...edit().feeSave, title: 'Wedding' } }));
    const res = await q.processSyncQueue();
    expect(res.droppedMutations.map((d) => d.kept)).toEqual([true]);
    expect(readRefusedLiveOps('u1')).toMatchObject([{ kind: 'eventChange', title: 'Wedding', reason: 'changed', feeRequest: REQ }]);
  });

  it('review M1: no room in "Not saved": it waits with what was typed, never lost', async () => {
    const { keepRefused, readRefusedLiveOps } = await import('@/lib/liveOutbox');
    while (keepRefused('u1', { kind: 'eventChange', action: 'update', title: 'x', fields: [] }, 'refused'));
    const full = readRefusedLiveOps('u1').length;
    mocks.db.fee = 1200;
    await q.enqueueMutation('update_event', edit());
    expect((await q.processSyncQueue()).droppedMutations).toEqual([]);
    expect(readRefusedLiveOps('u1')).toHaveLength(full);
    expect((await q.getPendingMutations()).map((m) => [m.lastError, m.retryCount])).toEqual([['BW_REFUSED_FULL', 0]]);
  });

  const added = { eventId: 'e1', updates: {}, extrasOnly: true, extras: { lineup: [{ user_id: 'leo', fee: 200 }, { user_id: 'sam', role: 'Drums', fee: 180 }], lineupBase: ['leo'], lineupOnlyNew: true, lineupSheet: { title: 'Wedding', symbol: '$', names: [{ user_id: 'leo', name: 'Leo Park' }, { user_id: 'sam', name: 'Sam Ortiz' }] } } };
  const lineupRefused = () => Object.assign(['lineup'], { error: { message: 'boom', code: 'P0001' } });

  it('second review (2): only someone added, given up: "Not saved" has who and the fee typed for them, once', async () => {
    const { readRefusedLiveOps } = await import('@/lib/liveOutbox');
    mocks.replayExtras.mockImplementation(async () => lineupRefused());
    await q.enqueueMutation('update_event', added);
    let last: Awaited<ReturnType<typeof q.processSyncQueue>> | undefined;
    for (let i = 0; i < q.MAX_RETRIES + 1; i++) {
      const res = await q.processSyncQueue(undefined, { force: true });
      if (res.dropped) last = res;
    }
    expect(last?.droppedMutations.map((d) => d.kept)).toEqual([true]);
    expect(readRefusedLiveOps('u1')).toMatchObject([{ kind: 'eventChange', title: 'Wedding', fields: ['Sam Ortiz: $180', 'lineup: Leo Park, Sam Ortiz'] }]);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('second review (3): someone added twice before it is sent: the last fee typed is the one saved, even if the first is given up', async () => {
    const { saveLineupEdit } = await import('@/lib/services/eventEdits');
    const sheet = (fee: number) => saveLineupEdit(
      { eventId: 'e1', bandId: 'b1', eventType: 'wedding', title: 'Wedding', date: '2027-06-12', time: '', actorId: 'u1', actorName: 'Ada', loadedIds: ['leo'], fees: { members: [], symbol: '$' } },
      [{ user_id: 'leo', fee: 200 }, { user_id: 'sam', role: 'Drums', fee }], null,
    );
    const addNew = async (_id: string, extras: any) => {
      for (const r of extras.lineup) if (!(r.user_id in mocks.db.members)) mocks.db.members[r.user_id] = r.fee;
      return [];
    };
    for (const firstGivenUp of [false, true]) {
      delete mocks.db.members.sam;
      mocks.replayExtras.mockReset();
      mocks.replayExtras.mockImplementation(addNew);
      if (firstGivenUp) for (let i = 0; i < q.MAX_RETRIES; i++) mocks.replayExtras.mockImplementationOnce(async () => lineupRefused());
      Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
      await sheet(200);
      await sheet(250);
      Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
      for (let i = 0; i < q.MAX_RETRIES + 1; i++) await q.processSyncQueue(undefined, { force: true });
      expect(mocks.db.members.sam).toBe(250);
      expect(await q.getPendingMutations()).toEqual([]);
    }
  });

  it('second review (8): no room in "Not saved": said once, not at every try', async () => {
    const { keepRefused, LIVE_REFUSED_EVENT } = await import('@/lib/liveOutbox');
    while (keepRefused('u1', { kind: 'eventChange', action: 'update', title: 'x', fields: [] }, 'refused'));
    const said: unknown[] = [];
    const hear = (e: Event) => { if ((e as CustomEvent).detail?.full) said.push((e as CustomEvent).detail); };
    window.addEventListener(LIVE_REFUSED_EVENT, hear);
    mocks.db.fee = 1200;
    await q.enqueueMutation('update_event', edit());
    await q.processSyncQueue(undefined, { force: true });
    await q.processSyncQueue(undefined, { force: true });
    window.removeEventListener(LIVE_REFUSED_EVENT, hear);
    expect(said).toEqual([{ userId: 'u1', kind: 'eventChange', full: true }]);
  });

  it('review M4: a to-do of the gig that keeps failing does not hold its fees', async () => {
    mocks.replayExtras.mockResolvedValueOnce(Object.assign(['tasks'], { error: { message: 'boom', code: 'P0001' } }));
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: {}, extrasOnly: true, extras: { tasks: { drafts: [], eventDate: '2027-06-12', initialIds: [] } } });
    await q.processSyncQueue();
    expect(await q.getPendingMutations()).toHaveLength(1);
    expect(await q.waitingFees('e1')).toBeNull();
    await q.enqueueMutation('update_event', edit());
    await q.processSyncQueue();
    expect(mocks.db).toMatchObject({ fee: 1050, members: { leo: 250 } });
  });

  it('review L4: the first edit given up, the second starts from the fees that one was made on', async () => {
    const second = { requestId: '22222222-2222-4222-8222-222222222222', expectedFee: 1050, members: [{ user_id: 'marta', expected: 300, fee: 320, name: 'Marta Ruiz' }, { user_id: 'leo', expected: 250, fee: 250, name: 'Leo Park' }] };
    await q.enqueueMutation('update_event', edit());
    await q.enqueueMutation('update_event', edit({ updates: { fee: 1070, _isPendingSync: true }, feeSave: second }));
    for (let i = 0; i < q.MAX_RETRIES; i++) {
      mocks.answers.push(SERVER_ERROR);
      await q.processSyncQueue(undefined, { force: true });
    }
    // In the pass that gave the first one up, the second went in, over $1,000 and Leo's $200.
    expect(mocks.db).toMatchObject({ fee: 1070, members: { marta: 320, leo: 250 } });
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('review L4: the first edit refused because of someone else: the second is not written over them either', async () => {
    mocks.db.members.leo = 260;
    await q.enqueueMutation('update_event', edit());
    await q.enqueueMutation('update_event', edit({ updates: { fee: 1070, _isPendingSync: true }, feeSave: { requestId: '22222222-2222-4222-8222-222222222222', expectedFee: 1050, members: [{ user_id: 'leo', expected: 250, fee: 240, name: 'Leo Park' }] } }));
    const res = await q.processSyncQueue();
    expect(res.droppedMutations.map((d) => d.changed)).toEqual(['fee', 'fee']);
    expect(mocks.db).toMatchObject({ fee: 1000, members: { leo: 260 } });
  });

  it('a gig still waiting to be created takes the fees with it, everyone keeps their role', async () => {
    const { createEvent } = await import('@/lib/services/events');
    vi.mocked(createEvent).mockResolvedValue({ data: { id: 'real' }, error: null } as never);
    await q.enqueueMutation('create_event', { eventData: { title: 'New gig', fee: 500 }, memberIds: [{ user_id: 'leo', role: 'Bass', fee: 200, status: 'pending' }] }, 'offline_1');
    await q.enqueueMutation('update_event', { eventId: 'offline_1', updates: { fee: 550, _isPendingSync: true }, feeSave: { requestId: REQ, expectedFee: 500, members: [members[1]] } });
    await q.processSyncQueue();
    expect(feeCalls()).toHaveLength(0);
    expect(vi.mocked(createEvent).mock.calls[0][0]).toMatchObject({ fee: 550 });
    expect(vi.mocked(createEvent).mock.calls[0][1]).toEqual([{ user_id: 'leo', role: 'Bass', fee: 250, status: 'pending' }]);
  });
});
