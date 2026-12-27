/**
 * Saves made from the overview's card editors: the same writes and the same
 * notices to the lineup as the Edit page, no more, no less.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const existing: { data: unknown; error: unknown } = { data: [], error: null };
const status = { now: 'confirmed' };
const notes = { now: null as string | null };
const calls: Array<[string, ...unknown[]]> = [];
const rpc = vi.fn(async (..._a: unknown[]): Promise<{ data: unknown; error: unknown }> => ({ data: 1, error: null }));

vi.mock('@/lib/supabase', () => {
  const chain: any = {
    select: (...a: unknown[]) => { calls.push(['select', ...a]); return chain; },
    eq: (...a: unknown[]) => { calls.push(['eq', ...a]); return chain; },
    in: (...a: unknown[]) => { calls.push(['in', ...a]); return chain; },
    delete: () => { calls.push(['delete']); return chain; },
    // The event as it is: cancelled meanwhile or not, and when the invites are sent again.
    maybeSingle: async () => ({ data: { id: 'e1', status: status.now, title: 'Wedding', event_date: '2026-12-05', start_time: '20:30:00', venue_name: 'Villa Rosa' }, error: null }),
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(existing).then(res, rej),
  };
  return {
    supabase: {
      from: (table: string) => { calls.push(['from', table]); return chain; },
      // The notes of the gig as it is now: read before the price's reason goes in them.
      rpc: (...a: unknown[]) => (a[0] === 'bw_event_private' ? Promise.resolve({ data: [{ event_id: 'e1', private: { internal_notes: notes.now } }], error: null }) : rpc(...a)),
    },
  };
});

const updateEvent = vi.fn(async (..._a: unknown[]) => ({ data: {}, error: null as unknown }));
vi.mock('../events', () => ({ updateEvent: (...a: unknown[]) => updateEvent(...a) }));
const saveEventLineup = vi.fn(async (..._a: unknown[]) => ({ error: null }));
vi.mock('../eventMemberMoney', async (orig) => ({
  ...(await orig<typeof import('../eventMemberMoney')>()),
  saveEventLineup: (...a: unknown[]) => saveEventLineup(...a),
  getEventMemberMoney: async () => ({ data: [], error: null }),
}));
const notifyEventMembersCreated = vi.fn(async (..._a: unknown[]) => undefined);
const notifyEventMembersRemoved = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../notifications', () => ({
  notifyEventMembersCreated: (...a: unknown[]) => notifyEventMembersCreated(...a),
  notifyEventMembersRemoved: (...a: unknown[]) => notifyEventMembersRemoved(...a),
}));
const syncEventTasks = vi.fn(async (..._a: unknown[]) => ({ error: null as unknown }));
vi.mock('../eventTasks', async (orig) => ({
  ...(await orig<typeof import('../eventTasks')>()),
  syncEventTasks: (...a: unknown[]) => syncEventTasks(...a),
}));
const enqueueMutation = vi.fn(async (..._a: unknown[]) => undefined);
const waiting: { fees: { gig?: number | null; members: Map<string, number> } | null; parts: string[] } = { fees: null, parts: [] };
const requestSync = vi.fn();
const rereadSyncQueue = vi.fn();
vi.mock('@/lib/offline/syncQueue', () => ({
  enqueueMutation: (...a: unknown[]) => enqueueMutation(...a),
  waitingFees: async () => waiting.fees,
  eventChangeWaiting: async (_id: string, parts: string[]) => parts.some((p) => waiting.parts.includes(p)),
  isOfflineEventId: () => false,
  rereadSyncQueue: () => rereadSyncQueue(),
}));
vi.mock('../eventRowSave', () => ({
  rowClashes: async () => [],
  saveEventRow: async (id: string, edit: { updates: Record<string, unknown> }) => {
    const { error } = await updateEvent(id, edit.updates);
    return error ? { kind: 'error', error } : { kind: 'saved', row: edit.updates };
  },
}));
vi.mock('@/lib/offline/syncNow', () => ({ requestSync: () => requestSync() }));

import { unsavedParts, retryUnsavedParts, clearUnsavedPartsForTests } from '@/lib/unsavedEventParts';
import { saveEventFees, saveEventFields, saveLineupEdit, saveTasksEdit, type LineupEditContext } from '../eventEdits';

const ctx: LineupEditContext = {
  eventId: 'e1',
  bandId: 'b1',
  eventType: 'wedding',
  title: 'Wedding',
  date: '2026-12-05',
  time: '20:30',
  venue: 'Villa Rosa',
  actorId: 'admin',
  actorName: 'Ada Admin',
};

const setOnline = (online: boolean) => Object.defineProperty(window.navigator, 'onLine', { value: online, configurable: true });

beforeEach(() => {
  calls.length = 0;
  existing.data = [];
  existing.error = null;
  status.now = 'confirmed';
  [updateEvent, saveEventLineup, notifyEventMembersCreated, notifyEventMembersRemoved, syncEventTasks, enqueueMutation].forEach((m) => m.mockClear());
  rpc.mockReset();
  requestSync.mockClear();
  rereadSyncQueue.mockClear();
  waiting.fees = null;
  waiting.parts = [];
  rpc.mockResolvedValue({ data: 1, error: null });
  setOnline(true);
  clearUnsavedPartsForTests();
});
afterEach(() => setOnline(true));

describe('saveEventFields', () => {
  it('updates the event row (the database trigger tells the lineup)', async () => {
    const res = await saveEventFields('e1', { updates: { event_date: '2026-12-06' }, opened: {} }, 'Wedding');
    expect(res).toMatchObject({ error: null });
    expect(updateEvent).toHaveBeenCalledWith('e1', { event_date: '2026-12-06' });
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
  });

  it('queues the edit offline, like the Edit page', async () => {
    setOnline(false);
    const res = await saveEventFields('e1', { updates: { notes: 'x' }, opened: {} }, 'Wedding');
    expect(res).toEqual({ error: null, offline: true });
    expect(updateEvent).not.toHaveBeenCalled();
    expect(enqueueMutation).toHaveBeenCalledWith('update_event', { eventId: 'e1', updates: { notes: 'x', _isPendingSync: true }, opened: {} });
  });

  // Dec 23: a write with no answer ends after 15 s. It waits like the others; a refusal is still said.
  it('no answer from the server: queued too; a refusal is not', async () => {
    updateEvent.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: request timed out (write)', code: '' } } as never);
    expect(await saveEventFields('e1', { updates: { notes: 'x' }, opened: {} }, 'Wedding')).toMatchObject({ error: null, offline: true });
    expect(enqueueMutation).toHaveBeenCalledTimes(1);
    updateEvent.mockResolvedValueOnce({ data: null, error: { message: 'permission denied', code: '42501' } } as never);
    expect((await saveEventFields('e1', { updates: { notes: 'x' }, opened: {} }, 'Wedding')).error).toBeTruthy();
    expect(enqueueMutation).toHaveBeenCalledTimes(1);
  });
});

describe('cancelled by another admin while a card was open (review 4)', () => {
  const said = 'This event was canceled meanwhile, so your changes weren’t saved. They’re still here.';
  it('a new date, a fee and the to-dos are not saved: the lineup hears nothing of a gig that is off', async () => {
    status.now = 'cancelled';
    expect((await saveEventFields('e1', { updates: { event_date: '2026-12-06' }, opened: {} }, 'Wedding', 'gig')).error?.message).toBe(said);
    expect((await saveEventFees('e1', { fee: 900 }, 'Wedding', { expectedFee: 800, members: [] }, 'gig')).error?.message).toBe(said);
    expect((await saveTasksEdit('e1', [], null, ['t1'], 'Wedding', 'gig')).error?.message).toBe(said);
    expect(updateEvent).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(syncEventTasks).not.toHaveBeenCalled();
    // Open as cancelled already: edited as before.
    expect((await saveEventFields('e1', { updates: { notes: 'x' }, opened: {} }, 'Wedding', null)).error).toBeNull();
  });

  it('kept with no signal: the date and the fee are checked when they are sent', async () => {
    setOnline(false);
    await saveEventFields('e1', { updates: { event_date: '2026-12-06' }, opened: {} }, 'Wedding', 'gig');
    await saveEventFees('e1', { fee: 900 }, 'Wedding', { expectedFee: 800, members: [] }, 'gig');
    expect(enqueueMutation.mock.calls.map((c) => (c[1] as { editedAs?: string }).editedAs)).toEqual(['gig', 'gig']);
  });
});

describe('saveLineupEdit', () => {
  const wanted = [{ user_id: 'admin', fee: 300, status: 'confirmed' as const }, { user_id: 'leo', role: 'Sax', fee: 250, status: 'pending' as const }];
  it('cancelled by another admin meanwhile: nobody is added or invited, and it says so', async () => {
    status.now = 'cancelled';
    const res = await saveLineupEdit({ ...ctx, editedAs: 'gig' }, wanted, null);
    expect(res.error?.message).toBe('This event was canceled meanwhile, so your changes weren’t saved. They’re still here.');
    expect(saveEventLineup).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
    // Open as cancelled already: its lineup is edited as before.
    expect((await saveLineupEdit({ ...ctx, editedAs: null }, wanted, null)).error).toBeNull();
  });

  it('kept with no signal, it is checked when it is sent', async () => {
    setOnline(false);
    await saveLineupEdit({ ...ctx, editedAs: 'gig' }, wanted, null);
    expect(enqueueMutation.mock.calls[0][1]).toMatchObject({ eventId: 'e1', editedAs: 'gig', extrasOnly: true });
  });

  // Urgent 12-20 #73 (review LOW 2): a gig with no start time is not announced at 20:00.
  it('a gig with no start time invites with no time', async () => {
    existing.data = [{ user_id: 'admin', status: 'confirmed', role: 'Guitar' }];
    await saveLineupEdit({ ...ctx, time: '' }, [
      { user_id: 'admin', fee: 300, status: 'confirmed' },
      { user_id: 'u-new', role: 'Sax', fee: 250, status: 'pending' },
    ], null);
    expect(notifyEventMembersCreated).toHaveBeenCalledTimes(1);
    expect((notifyEventMembersCreated.mock.calls[0] as unknown[])[4]).toBeNull();
  });

  // Dec 20 feedback 78: the first Save wrote Sam on the lineup, then the fee
  // failed, so nobody was told. The second Save finds Sam already there: he
  // still gets his invite (he was not on the lineup the editor opened with).
  it('a Save tried again after a failure invites who the first try added', async () => {
    existing.data = [
      { user_id: 'admin', status: 'confirmed', role: 'Guitar' },
      { user_id: 'u-sam', status: 'pending', role: 'Sax' },
    ];
    const res = await saveLineupEdit({ ...ctx, loadedIds: ['admin'] }, [
      { user_id: 'admin', fee: 300, status: 'confirmed' },
      { user_id: 'u-sam', role: 'Sax', fee: 250, status: 'pending' },
    ], { fee: 550 });
    expect(res.error).toBeNull();
    expect(res.added).toEqual(['u-sam']);
    expect(notifyEventMembersCreated).toHaveBeenCalledTimes(1);
    expect((notifyEventMembersCreated.mock.calls[0] as unknown[])[8]).toEqual(['u-sam']);
  });

  // Review M3: the insert of the invites refused answers { error }, it does not throw.
  it('invites refused: said, and kept to send again', async () => {
    existing.data = [{ user_id: 'admin', status: 'confirmed', role: 'Guitar' }];
    notifyEventMembersCreated.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } } as never);
    const res = await saveLineupEdit(ctx, [
      { user_id: 'admin', fee: 300, status: 'confirmed' },
      { user_id: 'u-new', role: 'Sax', fee: 250, status: 'pending' },
    ], null);
    expect(res.error).toBeNull();
    expect((res as { invitesFailed?: boolean }).invitesFailed).toBe(true);
    const parts = unsavedParts('e1');
    expect(parts.map((p) => [p.key, p.count])).toEqual([['invites', 1]]);

    existing.data = [
      { user_id: 'admin', status: 'confirmed', role: 'Guitar' },
      { user_id: 'u-new', status: 'pending', role: 'Sax' },
    ];
    notifyEventMembersCreated.mockClear();
    expect(await retryUnsavedParts('e1')).toBe(true);
    expect((notifyEventMembersCreated.mock.calls[0] as unknown[])[8]).toEqual(['u-new']);
    expect(unsavedParts('e1')).toEqual([]);
  });

  it('never invites again who was already on the lineup the editor opened with', async () => {
    existing.data = [
      { user_id: 'admin', status: 'confirmed', role: 'Guitar' },
      { user_id: 'u-sam', status: 'pending', role: 'Sax' },
    ];
    await saveLineupEdit({ ...ctx, loadedIds: ['admin', 'u-sam'] }, [
      { user_id: 'admin', fee: 300, status: 'confirmed' },
      { user_id: 'u-sam', role: 'Sax', fee: 250, status: 'pending' },
    ], null);
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
  });

  it('adds and removes as a diff and tells only who the Edit page told', async () => {
    existing.data = [
      { user_id: 'admin', status: 'confirmed', role: 'Guitar' },
      { user_id: 'u-keep', status: 'confirmed', role: 'Bass' },
      { user_id: 'u-gone', status: 'pending', role: 'Drums' },
      { user_id: 'u-declined', status: 'declined', role: 'Keys' },
    ];
    const res = await saveLineupEdit(
      ctx,
      [
        { user_id: 'admin', fee: 300, status: 'confirmed' },
        { user_id: 'u-keep', fee: 350, status: 'pending' },
        { user_id: 'u-new', role: 'Sax', fee: 250, status: 'pending' },
      ],
      { fee: 1100 },
    );
    expect(res.error).toBeNull();
    expect(res.added).toEqual(['u-new']);
    expect(res.removed).toEqual(['u-gone', 'u-declined']);
    // Who stays keeps their RSVP and role.
    expect(saveEventLineup).toHaveBeenCalledWith('e1', [
      { user_id: 'admin', fee: 300, status: 'confirmed', role: 'Guitar' },
      { user_id: 'u-keep', fee: 350, status: 'confirmed', role: 'Bass' },
      { user_id: 'u-new', role: 'Sax', fee: 250, status: 'pending' },
    ]);
    expect(calls).toContainEqual(['in', 'user_id', ['u-gone', 'u-declined']]);
    expect(updateEvent).toHaveBeenCalledWith('e1', { fee: 1100 });
    expect(notifyEventMembersCreated).toHaveBeenCalledTimes(1);
    expect(notifyEventMembersCreated).toHaveBeenCalledWith('b1', 'e1', 'Wedding', '2026-12-05', '20:30', 'wedding', 'admin', 'Ada Admin', ['u-new'], {
      venue: 'Villa Rosa',
      memberFees: { admin: 300, 'u-keep': 350, 'u-new': 250 },
      feeTbd: false,
      once: true,
    });
    // Not who had already declined.
    expect(notifyEventMembersRemoved).toHaveBeenCalledWith('b1', 'e1', 'Wedding', '2026-12-05', 'wedding', 'admin', 'Ada Admin', ['u-gone'], expect.any(String));
  });

  it('never notifies the admin who edits, and sends nothing when no one was added or removed', async () => {
    existing.data = [{ user_id: 'u1', status: 'pending', role: 'Bass' }];
    await saveLineupEdit(ctx, [{ user_id: 'u1', fee: 500, status: 'pending' }, { user_id: 'admin', role: 'Guitar', status: 'confirmed' }], null);
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
    expect(notifyEventMembersRemoved).not.toHaveBeenCalled();
    expect(updateEvent).not.toHaveBeenCalled();

    notifyEventMembersCreated.mockClear();
    existing.data = [{ user_id: 'u1', status: 'pending', role: 'Bass' }];
    await saveLineupEdit(ctx, [{ user_id: 'u1', fee: 600, status: 'pending' }], { fee: 600 });
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
    expect(notifyEventMembersRemoved).not.toHaveBeenCalled();
  });

  it('can take everyone off (the admin unticked themselves too)', async () => {
    existing.data = [{ user_id: 'admin', status: 'confirmed', role: 'Guitar' }];
    const res = await saveLineupEdit(ctx, [], null);
    expect(res.removed).toEqual(['admin']);
    expect(saveEventLineup).toHaveBeenCalledWith('e1', []);
    expect(notifyEventMembersRemoved).not.toHaveBeenCalled();
  });

  it('stops before notifying when a write fails', async () => {
    existing.data = [];
    saveEventLineup.mockResolvedValueOnce({ error: new Error('denied') } as never);
    const res = await saveLineupEdit(ctx, [{ user_id: 'u-new', role: 'Sax', status: 'pending' }], null);
    expect(res.error?.message).toBe('denied');
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
  });

  it('queues the lineup offline', async () => {
    setOnline(false);
    const wanted = [{ user_id: 'u1', fee: 100, status: 'pending' }];
    const res = await saveLineupEdit(ctx, wanted, { fee: 100 });
    expect(res.offline).toBe(true);
    expect(enqueueMutation).toHaveBeenCalledWith('update_event', {
      eventId: 'e1',
      updates: { fee: 100, _isPendingSync: true },
      extras: { lineup: wanted, removal: { bandId: ctx.bandId, eventType: ctx.eventType, actorId: ctx.actorId, actorName: ctx.actorName, ids: [], noticeId: expect.any(String) } },
    });
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
  });
});

describe('saveTasksEdit', () => {
  it('syncs the to-dos', async () => {
    const drafts = [{ id: 't1', title: 'Print setlists' }, { title: 'Book van' }];
    await saveTasksEdit('e1', drafts, '2026-12-05', ['t1', 't2'], 'Wedding');
    expect(syncEventTasks).toHaveBeenCalledWith('e1', drafts, '2026-12-05', ['t1', 't2']);
  });

  // A14: the title went back with it, over a rename made meanwhile.
  it('queues them offline as an extras-only edit: the event row is not written', async () => {
    setOnline(false);
    await saveTasksEdit('e1', [{ title: 'Book van' }], '2026-12-05', [], 'Wedding');
    expect(enqueueMutation).toHaveBeenCalledWith('update_event', {
      eventId: 'e1',
      updates: {},
      extrasOnly: true,
      extras: { tasks: { drafts: [{ title: 'Book van', clientId: expect.any(String) }], originalIds: [], eventDate: '2026-12-05' } },
    });
  });

  // Codex #297 round 3: the id of a new to-do is chosen when it is queued and
  // stored with the queue, so every replay sends the same one.
  it('a new to-do is queued with its id already chosen', async () => {
    setOnline(false);
    await saveTasksEdit('e1', [{ title: 'Book van' }, { id: 't1', title: 'Kept' }], '2026-12-05', ['t1'], 'Wedding');
    const payload = enqueueMutation.mock.calls[0][1] as any;
    const [fresh, kept] = payload.extras.tasks.drafts;
    expect(typeof fresh.clientId).toBe('string');
    expect(fresh.clientId.length).toBeGreaterThan(0);
    expect(kept.clientId).toBeUndefined();
  });

  it('a try that goes offline half-way queues the ids it already sent', async () => {
    let sent: any[] = [];
    syncEventTasks.mockImplementationOnce(async (...a: unknown[]) => {
      sent = (a[1] as any[]).map((d) => d.clientId);
      return { error: Object.assign(new TypeError('Failed to fetch'), {}) };
    });
    await saveTasksEdit('e1', [{ title: 'Book van' }], '2026-12-05', [], 'Wedding');
    const payload = enqueueMutation.mock.calls[0][1] as any;
    expect(sent[0]).toBeTruthy();
    expect(payload.extras.tasks.drafts[0].clientId).toBe(sent[0]);
  });
});

/**
 * 12-20 #118(b): the fees are saved only over the ones the sheet loaded (282's
 * bw_save_event_fees; the fees are not readable by clients), all or nothing.
 */
const LEO = { user_id: 'leo', expected: 200, fee: 250, name: 'Leo Park' };
const MARTA = { user_id: 'marta', expected: 300, fee: 300, name: 'Marta Ruiz' };
const feeCalls = () => rpc.mock.calls.filter(([n]) => n === 'bw_save_event_fees').map(([, a]) => a as any);
const queued = () => enqueueMutation.mock.calls[0][1] as any;
const NO_ANSWER = { data: null, error: { message: '<html><h1>502 Bad Gateway</h1></html>' }, status: 502 };

describe('the fee sheet', () => {
  const sheet = { expectedFee: 1000, members: [MARTA, LEO], symbol: '$' };
  const patch = { fee: 1050, payment_status: 'pending', internal_notes: 'Fee vs quote: Cash' };

  it('the gig’s fee, its status and notes and every musician’s fee are one save, each over the one loaded', async () => {
    expect(await saveEventFees('e1', patch, 'Wedding', sheet)).toEqual({ error: null });
    expect(feeCalls()).toEqual([
      {
        p_event_id: 'e1',
        p_request: expect.any(String),
        p_save: {
          expected_fee: 1000, fee: 1050, payment_status: 'pending', internal_notes: 'Fee vs quote: Cash',
          members: [{ user_id: 'marta', expected: 300, fee: 300 }, { user_id: 'leo', expected: 200, fee: 250 }],
        },
      },
    ]);
    expect(updateEvent).not.toHaveBeenCalled();
    expect(saveEventLineup).not.toHaveBeenCalled();
  });

  it('the reason goes in the notes as they are now: a line written since the sheet opened stays', async () => {
    notes.now = 'Door code 4411\nFee vs quote: Agency\nPayment answered at the price of: 1000';
    await saveEventFees('e1', { ...patch, internal_notes: 'Door code 4411\nFee vs quote: Cash' }, 'Wedding', sheet);
    await saveEventFees('e1', { ...patch, internal_notes: 'Door code 4411' }, 'Wedding', sheet);
    notes.now = null;
    expect(feeCalls().map((c) => c.p_save.internal_notes)).toEqual([
      'Door code 4411\nPayment answered at the price of: 1000\nFee vs quote: Cash',
      'Door code 4411\nPayment answered at the price of: 1000',
    ]);
  });

  it('gap a: only a musician’s fee changed, and someone else changed it meanwhile: refused, nothing written', async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    const res = await saveEventFees('e1', null, 'Wedding', sheet);
    expect((res.error as any)?.stale).toBe(true);
    expect(res.error?.message).toBe('Changed elsewhere. Reload to see the latest.');
    expect(feeCalls()[0].p_save).toEqual({ expected_fee: 1000, members: expect.any(Array) });
    expect(updateEvent).not.toHaveBeenCalled();
    expect(saveEventLineup).not.toHaveBeenCalled();
    expect(enqueueMutation).not.toHaveBeenCalled();
  });

  it('a fee typed with more than two decimals is sent in cents, as the database keeps it', async () => {
    await saveEventFees('e1', { ...patch, fee: 1050 }, 'Wedding', { ...sheet, members: [{ ...LEO, fee: 83.333 }] });
    expect(feeCalls()[0].p_save.members).toEqual([{ user_id: 'leo', expected: 200, fee: 83.33 }]);
  });

  it('an empty reply says nothing about the save: kept and sent again, never "Changed elsewhere"', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await saveEventFees('e1', patch, 'Wedding', sheet)).toEqual({ error: null, offline: true, online: true });
    expect(queued().feeSave.requestId).toBe(feeCalls()[0].p_request);
  });

  it('every save has its own id', async () => {
    await saveEventFees('e1', patch, 'Wedding', sheet);
    await saveEventFees('e1', patch, 'Wedding', sheet);
    expect(feeCalls()[0].p_request).not.toBe(feeCalls()[1].p_request);
  });

  it('offline: queued with what the sheet loaded, nothing sent', async () => {
    setOnline(false);
    expect(await saveEventFees('e1', patch, 'Wedding', sheet)).toEqual({ error: null, offline: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(queued()).toEqual({
      eventId: 'e1',
      updates: { ...patch, _isPendingSync: true },
      feeSave: { ...sheet, title: 'Wedding', requestId: expect.any(String) },
    });
    expect(requestSync).not.toHaveBeenCalled();
  });

  it('no answer (no signal, a gateway page): queued with the id already sent, and it says it is waiting, not offline', async () => {
    rpc.mockResolvedValue(NO_ANSWER as never);
    expect(await saveEventFees('e1', patch, 'Wedding', sheet)).toEqual({ error: null, offline: true, online: true });
    expect(queued().feeSave.requestId).toBe(feeCalls()[0].p_request);
    expect(requestSync).toHaveBeenCalledTimes(1);
  });

  it('the server’s own error is said, not queued', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Only band admins can change the fee' } });
    expect((await saveEventFees('e1', patch, 'Wedding', sheet)).error?.message).toBe('Only band admins can change the fee');
    expect(enqueueMutation).not.toHaveBeenCalled();
  });

  it('an earlier change of this gig still waits: it goes behind it, over the fees that one leaves', async () => {
    // Leo went to $220 and Marta to $310 in the edit that waits: the sheet starts from those.
    waiting.fees = { gig: 1020, members: new Map([['leo', 220], ['marta', 310]]) };
    const res = await saveEventFees('e1', patch, 'Wedding', { ...sheet, expectedFee: 1020, members: [{ ...MARTA, expected: 310, fee: 300 }, { ...LEO, expected: 220 }] });
    expect(res).toEqual({ error: null, offline: true, online: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(queued().feeSave.expectedFee).toBe(1020);
    expect(queued().feeSave.members).toEqual([
      { ...MARTA, expected: 310, fee: 300 },
      { ...LEO, expected: 220, fee: 250 },
    ]);
    expect(requestSync).toHaveBeenCalledTimes(1);
  });

  it('second review (4): made on fees older than the waiting change (another tab): it never undoes it, and the sheet reads it again', async () => {
    // The other tab took Leo from $200 to $250; this one still shows $200 and changes Marta only.
    waiting.fees = { gig: 1050, members: new Map([['leo', 250]]) };
    const res = await saveEventFees('e1', { ...patch, fee: 1020 }, 'Wedding', { ...sheet, expectedFee: 1000, members: [{ ...MARTA, fee: 320 }, { ...LEO, expected: 200, fee: 200 }] });
    expect((res.error as any)?.stale).toBe(true);
    expect(enqueueMutation).not.toHaveBeenCalled();
    expect(rereadSyncQueue).toHaveBeenCalledTimes(1);
  });

  it('a database before 282: written as it always was, roles kept', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_save_event_fees' } });
    existing.data = [{ user_id: 'leo', status: 'confirmed', role: 'Bass' }, { user_id: 'marta', status: 'pending', role: 'Vocals' }];
    expect(await saveEventFees('e1', patch, 'Wedding', sheet)).toEqual({ error: null });
    expect(saveEventLineup).toHaveBeenCalledWith('e1', [
      { user_id: 'marta', status: 'pending', role: 'Vocals', fee: 300 },
      { user_id: 'leo', status: 'confirmed', role: 'Bass', fee: 250 },
    ]);
    expect(updateEvent).toHaveBeenCalledWith('e1', patch);
  });
});

describe('the lineup sheet of a gig', () => {
  const wanted = [
    { user_id: 'marta', fee: 300, status: 'pending' },
    { user_id: 'leo', fee: 250, status: 'pending' },
    { user_id: 'sam', role: 'Drums', fee: 180, status: 'pending' },
  ];
  const gig = { ...ctx, loadedIds: ['marta', 'leo'], fees: { members: [LEO] } };
  beforeEach(() => {
    existing.data = [{ user_id: 'marta', status: 'confirmed', role: 'Vocals' }, { user_id: 'leo', status: 'confirmed', role: 'Bass' }];
  });

  it('the changed fee goes first, over the one loaded; then only who is new is written', async () => {
    const res = await saveLineupEdit(gig, wanted, null);
    expect(res.error).toBeNull();
    expect(feeCalls()[0].p_save).toEqual({ members: [{ user_id: 'leo', expected: 200, fee: 250 }] });
    // Not Marta: her fee may have been changed by someone else since.
    expect(saveEventLineup).toHaveBeenCalledWith('e1', [{ user_id: 'sam', role: 'Drums', fee: 180, status: 'pending' }]);
    expect(res.added).toEqual(['sam']);
  });

  it('no fee changed: nothing to check, only who is new is written', async () => {
    await saveLineupEdit({ ...gig, fees: { members: [] } }, wanted, null);
    expect(rpc).not.toHaveBeenCalled();
    expect(saveEventLineup).toHaveBeenCalledWith('e1', [expect.objectContaining({ user_id: 'sam' })]);
  });

  it('gap a: the fee changed elsewhere: nobody added or taken off, no notice', async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    const res = await saveLineupEdit(gig, [wanted[1], wanted[2]], null);
    expect((res.error as any)?.stale).toBe(true);
    expect(res.feesSaved).toBeUndefined();
    expect(saveEventLineup).not.toHaveBeenCalled();
    expect(calls.some(([k]) => k === 'delete')).toBe(false);
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
  });

  it('the fees went in and adding someone failed: it says so, for the retry', async () => {
    saveEventLineup.mockResolvedValueOnce({ error: new Error('lineup failed') } as never);
    const res = await saveLineupEdit(gig, wanted, null);
    expect(res.error?.message).toBe('lineup failed');
    expect(res.feesSaved).toBe(true);
  });

  it('the fee went in and the first try stopped before anyone was told: who it added is told on the second (#742 with #754)', async () => {
    // Sam's row was written by the first try; the sheet still starts from Marta and Leo.
    existing.data = [...(existing.data as object[]), { user_id: 'sam', status: 'pending', role: 'Drums' }] as never;
    const res = await saveLineupEdit({ ...gig, fees: { members: [] } }, wanted, null);
    expect(res.added).toEqual(['sam']);
    expect(notifyEventMembersCreated.mock.calls[0][8]).toEqual(['sam']);
  });

  it('behind a change that still waits: the entry keeps who to invite (#742 with #754)', async () => {
    waiting.fees = { members: new Map([['leo', 200]]) };
    await saveLineupEdit(gig, wanted, null);
    expect(queued().extras).toMatchObject({ lineupOnlyNew: true, invite: { ids: ['sam'] } });
  });

  it('offline: one entry with the lineup and the fee it replaces', async () => {
    setOnline(false);
    await saveLineupEdit(gig, wanted, null);
    expect(queued()).toEqual({
      eventId: 'e1', updates: {}, extrasOnly: true,
      extras: { lineup: wanted, lineupBase: ['marta', 'leo'], lineupOnlyNew: true, lineupSheet: { title: 'Wedding', symbol: undefined, names: undefined },
        // Who was added is invited once it is sent (#742).
        invite: expect.objectContaining({ bandId: 'b1', actorId: 'admin', ids: ['sam'], memberFees: { marta: 300, leo: 250, sam: 180 } }) },
      feeSave: { requestId: expect.any(String), title: queued().feeSave.title, members: [LEO] },
    });
    expect(queued().feeSave.title).toBeTruthy();
  });

  it('the fees went in and the signal went: the rest is queued without them', async () => {
    existing.error = { message: 'Failed to fetch' };
    const res = await saveLineupEdit(gig, wanted, null);
    expect(res.offline).toBe(true);
    expect(queued().feeSave).toBeUndefined();
    expect(queued().extras.lineupOnlyNew).toBe(true);
  });

  it('second review (2): only someone added: the entry says who, for "Not saved"', async () => {
    setOnline(false);
    const names = [{ user_id: 'marta', name: 'Marta Ruiz' }, { user_id: 'leo', name: 'Leo Park' }, { user_id: 'sam', name: 'Sam Ortiz' }];
    await saveLineupEdit({ ...gig, fees: { members: [], symbol: '$', lineup: names } }, wanted, null);
    expect(queued().feeSave).toBeUndefined();
    expect(queued().extras.lineupSheet).toEqual({ title: 'Wedding', symbol: '$', names });
  });

  it('second review (3): someone added in a waiting change, added again with another fee: that fee is changed', async () => {
    waiting.fees = { members: new Map([['sam', 200]]) };
    await saveLineupEdit({ ...gig, fees: { members: [] } }, [wanted[0], { ...wanted[1], fee: 200 }, { ...wanted[2], fee: 250 }], null);
    expect(queued().feeSave.members).toEqual([expect.objectContaining({ user_id: 'sam', expected: 200, fee: 250 })]);
    // The same fee again: nothing to change.
    enqueueMutation.mockClear();
    await saveLineupEdit({ ...gig, fees: { members: [] } }, [{ ...wanted[2], fee: 200 }], null);
    expect(queued().feeSave).toBeUndefined();
  });

  it('second review (4): a lineup made on fees older than the waiting change: nothing queued', async () => {
    waiting.fees = { members: new Map([['leo', 250]]) };
    const res = await saveLineupEdit({ ...gig, fees: { members: [{ ...LEO, expected: 200, fee: 220 }] } }, wanted, null);
    expect((res.error as any)?.stale).toBe(true);
    expect(enqueueMutation).not.toHaveBeenCalled();
  });
});

describe('re-check of #742: the invites of a lineup edit', () => {
  const wanted = [
    { user_id: 'admin', fee: 300, status: 'confirmed' },
    { user_id: 'u-new', fee: 250, status: 'pending' },
  ];

  // R1, second way: the people saved, the fee step failed, and nobody was ever told.
  it('the people saved and the fee step failed: they are still invited', async () => {
    existing.data = [{ user_id: 'admin', status: 'confirmed', role: null }];
    updateEvent.mockResolvedValueOnce({ data: {}, error: new Error('no') });
    const res = await saveLineupEdit({ ...ctx, loadedIds: ['admin'] }, wanted, { fee: 550 });
    expect(res.error).toBeTruthy();
    expect(notifyEventMembersCreated).toHaveBeenCalledTimes(1);
    expect(notifyEventMembersCreated.mock.calls[0][8]).toEqual(['u-new']);
  });

  // The merge of the two: with the fees checked (282), the retry after a failed fee step writes no row again.
  it('a gig: added by an earlier try of this save that then failed, they are invited by the next one', async () => {
    existing.data = [{ user_id: 'admin', status: 'confirmed', role: null }, { user_id: 'u-new', status: 'pending', role: null }];
    await saveLineupEdit({ ...ctx, loadedIds: ['admin'], fees: { members: [] } }, wanted, null);
    expect((saveEventLineup.mock.calls[0] as any)?.[1] ?? []).toEqual([]);
    expect(notifyEventMembersCreated.mock.calls[0]?.[8]).toEqual(['u-new']);
  });

  // R4, from the page.
  it('saved offline: the queue keeps who to invite', async () => {
    setOnline(false);
    await saveLineupEdit({ ...ctx, loadedIds: ['admin'] }, wanted, null);
    expect((enqueueMutation.mock.calls[0][1] as any).extras.invite).toMatchObject({ bandId: 'b1', actorId: 'admin', eventType: 'wedding', ids: ['u-new'] });
  });
});

// Review of the audit's M4.
it('the lineup sheet hands its invites the account the save began with', async () => {
  const src = (await import('../eventEdits?raw')).default as string;
  const body = src.slice(src.indexOf('export async function saveLineupEdit'));
  expect(body.indexOf('const epoch = accountEpoch();')).toBeGreaterThan(0);
  expect(body.indexOf('const epoch = accountEpoch();')).toBeLessThan(body.indexOf('await '));
  expect(body).toMatch(/ctx\.actorId,\n      \{ epoch \},/);
});
