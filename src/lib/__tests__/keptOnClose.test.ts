// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Rule of Dec 26: what a person does and then closes the app on, seconds later, is never lost
 * without a word. Each case taps, closes the app (`close`: a new page, only the device's storage
 * stays) and opens it again.
 */
const server = vi.hoisted(() => ({ rows: {} as Record<string, { id: string; updated_at: string }[]>, deleted: [] as string[], date: vi.fn(), session: 'u1', down: false }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }), getSession: async () => ({ data: { session: null } }) },
    rpc: (name: string, args: unknown) => (name === 'bw_answer_date_hold' ? server.date(args) : Promise.resolve({ data: null, error: null })),
    from: (table: string) => {
      const down = { data: null, error: { message: 'Failed to fetch' } };
      const q = {
        del: false, ids: [] as string[],
        select: () => q, update: () => q, delete: () => ((q.del = true), q),
        eq: (col: string, v: string) => (col === 'id' && (q.ids = [v]), q),
        in: (_c: string, v: string[]) => ((q.ids = v), q),
        maybeSingle: () => q, order: () => q, limit: () => q,
        then: (ok: (r: unknown) => unknown) => {
          // The person's own row: no answer before the app is closed.
          if (table === 'event_members') return new Promise(() => {});
          if (server.down) return Promise.resolve(down).then(ok);
          const found = (server.rows[table] ?? []).filter((r) => q.ids.includes(r.id));
          if (q.del) {
            server.deleted.push(...q.ids.map((id) => `${table}:${id}`));
            server.rows[table] = (server.rows[table] ?? []).filter((r) => !q.ids.includes(r.id));
          }
          return Promise.resolve({ data: found, error: null }).then(ok);
        },
      };
      return q;
    },
  },
}));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => server.session }));

/** The browser's locks: gone with the page that has them. */
let held = new Set<string>();
const locks = {
  request: (name: string, a: unknown, b?: unknown) => {
    const run = (typeof a === 'function' ? a : b) as (l: unknown) => Promise<unknown>;
    if (name.startsWith('bw:held:')) held.add(name);
    return Promise.resolve(run({ name }));
  },
  query: async () => ({ held: [...held].map((name) => ({ name })), pending: [] }),
};

async function open(user = 'u1') {
  vi.resetModules();
  const [account, writes, deletes, answers, queue, rsvp, over, outbox, api, gone, hold, dates] = await Promise.all([
    import('../deviceAccount'), import('../heldWrites'), import('../deferredDelete'), import('../rowAnswer'), import('../offline/syncQueue'), import('../offline/rsvpQueue'),
    import('../offline/handOver'), import('../liveOutbox'), import('../services/liveOutboxApi'), import('../heldDeletes'), import('../sendHoldAnswer'), import('../dateHolds'),
  ]);
  account.setDeviceAccount(user);
  queue.setOfflineQueueUser(user);
  return {
    account, writes, deletes, answers, queue, rsvp, over, outbox, api, gone, hold, dates,
    /** What the app does as it opens (useLiveOutboxFlush). */
    start: async () => {
      const again = await writes.freeHeld(user);
      await over.handOver(user);
      if (navigator.onLine) await outbox.flushLiveOutbox(user, api.liveOutboxApi, { force: true });
      return again;
    },
    waiting: async () => (await queue.getPendingMutations()).map((m) => ({ type: m.type, payload: m.payload })),
  };
}
const close = () => {
  held = new Set();
  vi.clearAllTimers();
};
const online = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });

const meta = { eventId: 'ev1', title: 'Friday at The Loft', bandId: 'b1', eventType: 'gig' as const, date: '2027-01-08', startTime: '20:00', previousStatus: 'pending', seenAt: null };
const song = { id: 's1', updated_at: '2026-12-20T10:00:00+00:00' };
const row = { eventId: 'ev2', date: '2027-01-09', startTime: '20:00:00', endTime: null };

beforeEach(() => {
  localStorage.clear();
  held = new Set();
  Object.assign(server, { rows: { songs: [{ ...song }] }, deleted: [], session: 'u1', down: false });
  server.date.mockReset().mockResolvedValue({ error: null });
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
  online(true);
});
afterEach(() => vi.useRealTimers());

describe('an answer given on a row', () => {
  const send = () => new Promise<void>(() => {});

  it('closed within the ten seconds: it waits in the queue as the app opens, with the id it was given', async () => {
    const a = await open();
    const op = a.rsvp.answerOp('m1', 'confirmed', meta);
    a.answers.giveAnswer('ev1', 'yes', send, op);
    close();
    const b = await open();
    await b.start();
    const waiting = await b.waiting();
    expect(waiting).toEqual([{ type: 'rsvp', payload: expect.objectContaining({ eventId: 'ev1', status: 'confirmed', date: '2027-01-08', startTime: '20:00', seenAt: null }) }]);
    expect(waiting[0].payload.requestId).toBe((op as { payload: { requestId: string } }).payload.requestId);
    expect(b.outbox.readLiveOutbox('u1')).toEqual([]);
    // Opened once more: still once.
    close();
    const c = await open();
    await c.start();
    expect(await c.waiting()).toHaveLength(1);
  });

  it('closed while it is on its way: the same', async () => {
    const a = await open();
    a.answers.giveAnswer('ev1', 'no', send, a.rsvp.answerOp('m1', 'declined', meta));
    void a.answers.sendAnswerNow('ev1');
    close();
    const b = await open();
    await b.start();
    expect((await b.waiting()).map((m) => m.payload.status)).toEqual(['declined']);
  });

  it('no signal as it opens: it waits, and the lists show it', async () => {
    const a = await open();
    a.answers.giveAnswer('ev1', 'yes', send, a.rsvp.answerOp('m1', 'confirmed', meta));
    close();
    online(false);
    const b = await open();
    await b.start();
    expect((await b.rsvp.pendingRsvps()).map((r) => r.eventId)).toEqual(['ev1']);
  });

  it('sent from the page itself (no Undo), closed while the row is read: kept too, and sent from a row it goes with that id', async () => {
    const a = await open();
    void a.rsvp.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta });
    const [op] = a.writes.kept('tap');
    expect(op).toMatchObject({ type: 'rsvp', key: 'answer:ev1', payload: { status: 'confirmed', date: '2027-01-08' } });
    close();
    const b = await open();
    await b.start();
    expect((await b.waiting()).map((m) => m.payload.requestId)).toEqual([(op.payload as { requestId: string }).requestId]);
    const c = await open();
    const fromRow = c.rsvp.answerOp('m4', 'declined', { ...meta, eventId: 'ev4' });
    c.answers.giveAnswer('ev4', 'no', send, fromRow);
    await c.rsvp.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm4', status: 'declined', online: false, meta: { ...meta, eventId: 'ev4' } });
    expect((await c.waiting()).find((m) => m.payload.eventId === 'ev4')?.payload.requestId).toBe((fromRow as { payload: { requestId: string } }).payload.requestId);
  });

  it('undone, or saved: nothing is left to send', async () => {
    const a = await open();
    a.answers.giveAnswer('ev1', 'yes', send, a.rsvp.answerOp('m1', 'confirmed', meta));
    expect(a.answers.undoAnswer('ev1')).toBe(true);
    a.answers.giveAnswer('ev3', 'yes', async () => {}, a.rsvp.answerOp('m3', 'confirmed', { ...meta, eventId: 'ev3' }));
    await a.answers.sendAnswerNow('ev3');
    close();
    const b = await open();
    await b.start();
    expect(await b.waiting()).toEqual([]);
  });

  it('is only its account’s, on this device too', async () => {
    const a = await open();
    a.answers.giveAnswer('ev1', 'yes', send, a.rsvp.answerOp('m1', 'confirmed', meta));
    close();
    const other = await open('u2');
    await other.start();
    expect(await other.waiting()).toEqual([]);
    close();
    const b = await open();
    await b.start();
    expect(await b.waiting()).toHaveLength(1);
  });

  it('another page still open on it keeps it: only one sends', async () => {
    const a = await open();
    a.answers.giveAnswer('ev1', 'yes', send, a.rsvp.answerOp('m1', 'confirmed', meta));
    const b = await open(); // a second tab: the first is not closed
    expect(await b.start()).toBeGreaterThan(0);
    expect(await b.waiting()).toEqual([]);
    expect(b.outbox.waitingChanges('u1')).toBe(0);
  });

  it('without the browser’s locks, by the time it had to be sent', async () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined });
    const a = await open();
    a.answers.giveAnswer('ev1', 'yes', send, a.rsvp.answerOp('m1', 'confirmed', meta));
    close();
    const b = await open();
    expect(await b.start()).toBeGreaterThan(0);
    expect(await b.waiting()).toEqual([]);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 17_000);
    expect(await b.start()).toBeNull();
    vi.restoreAllMocks();
    expect(await b.waiting()).toHaveLength(1);
  });
});

describe('a possible date', () => {
  it('closed before it is sent: sent for the day and time shown', async () => {
    const a = await open();
    a.answers.giveAnswer('ev2', 'yes', () => new Promise(() => {}), a.dates.dateAnswerOp(row, 'free'));
    close();
    const b = await open();
    expect(b.writes.kept('date')).toHaveLength(1);
    await b.start();
    expect(server.date).toHaveBeenCalledTimes(1);
    expect(server.date).toHaveBeenCalledWith({ p_event_id: 'ev2', p_answer: 'free', p_date: '2027-01-09', p_start_time: '20:00', p_end_time: null });
    expect(b.outbox.readLiveOutbox('u1')).toEqual([]);
  });

  it('the day moved meanwhile: not sent again, and said', async () => {
    const a = await open();
    a.answers.giveAnswer('ev2', 'no', () => new Promise(() => {}), a.dates.dateAnswerOp(row, 'busy'));
    close();
    server.date.mockResolvedValue({ error: { code: 'BWD01', message: 'moved' } });
    const said: string[] = [];
    const listen = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', listen);
    const b = await open();
    await b.start();
    await b.start();
    window.removeEventListener('bw:toast', listen);
    expect(server.date).toHaveBeenCalledTimes(1);
    expect(said).toEqual(['The date changed. Check it and answer again.']);
  });

  it('no signal: it waits on this device, and goes', async () => {
    const a = await open();
    server.date.mockResolvedValue({ error: { message: 'Failed to fetch' } });
    await a.hold.sendHoldAnswer(row, 'free');
    expect(a.outbox.waitingChanges('u1')).toBe(1);
    const shown = { ...row, bandId: 'b1', bandName: '', venueName: null, venueCity: null, myAnswer: null, answeredAt: null };
    expect(a.dates.withWaitingDates([shown, { ...shown, date: '2027-01-10' }]).map((h) => h.myAnswer)).toEqual(['free', null]);
    server.date.mockResolvedValue({ error: null });
    await a.start();
    expect(a.outbox.waitingChanges('u1')).toBe(0);
  });
});

describe('a delete with Undo', () => {
  const later = (app: Awaited<ReturnType<typeof open>>) =>
    app.deletes.scheduleDelete({ key: 'song:s1', label: 'Paper Boats', keep: app.gone.deleteOp('song', song, 'Paper Boats'), run: () => new Promise(() => {}), restore: () => {} });

  it('closed before it ran: off the lists at once as it opens, deleted once', async () => {
    const a = await open();
    later(a);
    close();
    const b = await open();
    expect(b.gone.withoutGone('song', [song, { id: 's2' }]).map((x) => x.id)).toEqual(['s2']);
    await b.start();
    await b.start();
    expect(server.deleted).toEqual(['songs:s1']);
  });

  it('undone: never deleted', async () => {
    const a = await open();
    later(a);
    a.deletes.undoDelete('song:s1');
    expect(a.gone.isGone('song', 's1')).toBe(false);
    close();
    const b = await open();
    await b.start();
    expect(server.deleted).toEqual([]);
  });

  it('changed by somebody else meanwhile: theirs stays, asked about, and deleted only when said again', async () => {
    const a = await open();
    later(a);
    close();
    server.rows.songs[0].updated_at = '2026-12-26T12:00:00+00:00';
    const b = await open();
    await b.start();
    expect(server.deleted).toEqual([]);
    expect(b.gone.isGone('song', 's1')).toBe(false);
    const [asked] = b.outbox.readRefusedLiveOps('u1');
    expect(asked).toMatchObject({ kind: 'delete', title: 'Paper Boats', reason: 'changed' });
    await b.api.sendDeleteAgain('u1', asked);
    expect(server.deleted).toEqual(['songs:s1']);
    expect(b.outbox.readRefusedLiveOps('u1')).toEqual([]);
  });

  it('no signal as it runs: it stays off the lists, and goes later', async () => {
    const a = await open();
    const restore = vi.fn();
    a.deletes.scheduleDelete({ key: 'song:s1', label: 'Paper Boats', keep: a.gone.deleteOp('song', song, 'Paper Boats'), run: async () => ({ error: new TypeError('Failed to fetch') }), restore });
    await a.deletes.flushDelete('song:s1');
    expect(restore).not.toHaveBeenCalled();
    expect(a.deletes.deleteFailure()).toBeNull();
    expect(a.gone.isGone('song', 's1')).toBe(true);
    await a.start();
    expect(server.deleted).toEqual(['songs:s1']);
  });

  it('refused: the row is back, and nothing waits', async () => {
    const a = await open();
    const restore = vi.fn();
    a.deletes.scheduleDelete({ key: 'song:s1', label: 'Paper Boats', keep: a.gone.deleteOp('song', song, 'Paper Boats'), run: async () => ({ error: Object.assign(new Error('no'), { code: '42501' }) }), restore });
    await a.deletes.flushDelete('song:s1');
    expect(restore).toHaveBeenCalledTimes(1);
    expect(a.outbox.readLiveOutbox('u1')).toEqual([]);
  });
});

describe('a to-do taken out with Undo', () => {
  const todo = { id: 'td1', event_id: 'ev1', title: 'Bring the PA', is_completed: false, due_date: '2027-01-07', assigned_to: 'u2', assignee_ids: ['u2'], required: false, notes: null };
  const later = async (a: Awaited<ReturnType<typeof open>>) => {
    const tasks = await import('../services/eventTasks');
    a.writes.hold({ kind: 'delete', key: 'todo:td1', what: 'todo', ids: ['td1'], title: todo.title, todo: { eventId: 'ev1', was: [tasks.todoSeen(todo)] } });
    return tasks;
  };
  beforeEach(() => {
    server.rows.rehearsal_tasks = [{ ...todo }] as never;
  });

  it('closed before the ten seconds are over: off every list as the app opens, and deleted once', async () => {
    const a = await open();
    await later(a);
    close();
    const b = await open();
    const { withWaitingTasks } = await import('../services/eventTasks');
    expect(withWaitingTasks([todo], [], 'ev1')).toEqual([]);
    await b.start();
    await b.start();
    expect(server.deleted).toEqual(['rehearsal_tasks:td1']);
  });

  it.each([['ticked', { is_completed: true }], ['given to somebody else', { assignee_ids: ['u3'], assigned_to: 'u3' }], ['its day moved', { due_date: '2027-01-05' }], ['renamed', { title: 'Bring the big PA' }]])('%s by somebody else meanwhile: it stays, asked about, and goes only when said again', async (_what, change) => {
    const a = await open();
    await later(a);
    close();
    Object.assign(server.rows.rehearsal_tasks[0], change);
    const b = await open();
    await b.start();
    expect(server.deleted).toEqual([]);
    expect(b.gone.isGone('todo', 'td1')).toBe(false);
    const [asked] = b.outbox.readRefusedLiveOps('u1');
    expect(asked).toMatchObject({ kind: 'delete', title: 'Bring the PA', reason: 'changed' });
    await b.api.sendDeleteAgain('u1', asked);
    expect(server.deleted).toEqual(['rehearsal_tasks:td1']);
    expect(b.outbox.readRefusedLiveOps('u1')).toEqual([]);
  });

  it('gone already: nothing to say', async () => {
    const a = await open();
    await later(a);
    close();
    server.rows.rehearsal_tasks = [];
    const b = await open();
    await b.start();
    expect(server.deleted).toEqual([]);
    expect(b.outbox.readRefusedLiveOps('u1')).toEqual([]);
    expect(b.outbox.readLiveOutbox('u1')).toEqual([]);
  });
});

describe('a tap still being saved', () => {
  it('closed before the answer: a to-do, a gig canceled and a vote wait in the queue, once each', async () => {
    const a = await open();
    const actions = await import('../offline/keptActions');
    const never = () => new Promise<never>(() => {});
    void a.writes.holding(a.writes.todoOp('ev1', 'td1', { drafts: [{ id: 'td1', title: 'Bring the PA', done: true }], originalIds: [], eventDate: null } as never), never);
    void actions.sendOrKeep('cancel_gig', { eventId: 'ev9', title: 'Harbor Hall' } as never, never);
    a.writes.hold({ kind: 'tap', key: 'poll_vote:p1', type: 'poll_vote', payload: { pollId: 'p1', userId: 'u1', overlay: { votes: { o1: true } } } });
    close();
    const b = await open();
    await b.start();
    await b.start();
    expect((await b.waiting()).map((m) => m.type).sort()).toEqual(['cancel_gig', 'poll_vote', 'update_event']);
  });

  it('answered: nothing waits; taken back while it was on its way: never sent', async () => {
    const a = await open();
    const actions = await import('../offline/keptActions');
    await actions.sendOrKeep('cancel_gig', { eventId: 'ev8', title: 'Harbor Hall' } as never, async () => 1);
    void actions.sendOrKeep('delete_event', { eventId: 'ev9', title: 'Harbor Hall' } as never, () => new Promise<never>(() => {}));
    await new Promise((r) => setTimeout(r, 0));
    void actions.takeBack('delete_event', { eventId: 'ev9' });
    close();
    const b = await open();
    await b.start();
    expect(await b.waiting()).toEqual([]);
  });

  it('the admins were being told of an answer: they still are, by its id', async () => {
    const a = await open();
    const input = { bandId: 'b1', eventId: 'ev1', title: 'Friday at The Loft', eventType: 'gig', memberName: 'Sam', memberUserId: 'u1', status: 'confirmed' as const, previousStatus: 'pending', requestId: 'r-1' };
    a.writes.hold({ kind: 'tap', key: 'untold:ev1', type: 'untold', payload: input });
    close();
    const b = await open();
    const now = await import('../answerNotice');
    server.down = true;
    await b.start();
    expect(now.untoldAnswers('u1')).toEqual([expect.objectContaining({ eventId: 'ev1', requestId: 'r-1' })]);
  });
});
