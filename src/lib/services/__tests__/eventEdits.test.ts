/**
 * Saves made from the overview's card editors: the same writes and the same
 * notices to the lineup as the Edit page, no more, no less.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const existing: { data: unknown; error: unknown } = { data: [], error: null };
const calls: Array<[string, ...unknown[]]> = [];
const rpc = vi.fn(async (..._a: unknown[]): Promise<{ data: unknown; error: unknown }> => ({ data: 1, error: null }));

vi.mock('@/lib/supabase', () => {
  const chain: any = {
    select: (...a: unknown[]) => { calls.push(['select', ...a]); return chain; },
    eq: (...a: unknown[]) => { calls.push(['eq', ...a]); return chain; },
    in: (...a: unknown[]) => { calls.push(['in', ...a]); return chain; },
    delete: () => { calls.push(['delete']); return chain; },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(existing).then(res, rej),
  };
  return {
    supabase: {
      from: (table: string) => { calls.push(['from', table]); return chain; },
      rpc: (...a: unknown[]) => rpc(...a),
    },
  };
});

const updateEvent = vi.fn(async (..._a: unknown[]) => ({ data: {}, error: null as unknown }));
vi.mock('../events', () => ({ updateEvent: (...a: unknown[]) => updateEvent(...a) }));
const saveEventLineup = vi.fn(async (..._a: unknown[]) => ({ error: null }));
vi.mock('../eventMemberMoney', () => ({ saveEventLineup: (...a: unknown[]) => saveEventLineup(...a) }));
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
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: (...a: unknown[]) => enqueueMutation(...a) }));

import { saveEventFields, saveLineupEdit, saveTasksEdit, type LineupEditContext } from '../eventEdits';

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
  [updateEvent, saveEventLineup, notifyEventMembersCreated, notifyEventMembersRemoved, syncEventTasks, enqueueMutation].forEach((m) => m.mockClear());
  rpc.mockReset();
  rpc.mockResolvedValue({ data: 1, error: null });
  setOnline(true);
});
afterEach(() => setOnline(true));

describe('saveEventFields', () => {
  it('updates the event row (the database trigger tells the lineup)', async () => {
    const res = await saveEventFields('e1', { event_date: '2026-12-06' }, 'Wedding');
    expect(res).toEqual({ error: null });
    expect(updateEvent).toHaveBeenCalledWith('e1', { event_date: '2026-12-06' });
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
  });

  it('queues the edit offline, like the Edit page', async () => {
    setOnline(false);
    const res = await saveEventFields('e1', { notes: 'x' }, 'Wedding');
    expect(res).toEqual({ error: null, offline: true });
    expect(updateEvent).not.toHaveBeenCalled();
    expect(enqueueMutation).toHaveBeenCalledWith('update_event', { eventId: 'e1', updates: { notes: 'x', _isPendingSync: true } });
  });
});

describe('saveLineupEdit', () => {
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
    });
    // Not who had already declined.
    expect(notifyEventMembersRemoved).toHaveBeenCalledWith('b1', 'e1', 'Wedding', '2026-12-05', 'wedding', 'admin', 'Ada Admin', ['u-gone']);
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
      extras: { lineup: wanted },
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
 * 12-20 #118(b): the fee sheet saves over the fee it loaded only (282's
 * bw_set_event_fee; events.fee is not readable by clients).
 */
describe('the fee is saved only over the fee the sheet loaded', () => {
  const lineup = [{ user_id: 'u1', fee: 800, status: 'pending' }];

  it('stale (0 rows): the error says so and nothing else is written', async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    const res = await saveEventFields('e1', { fee: 900, notes: 'x' }, 'Wedding', 1000);
    expect((res.error as any)?.stale).toBe(true);
    expect(res.error?.message).toBe('Changed elsewhere. Reload to see the latest.');
    expect(rpc).toHaveBeenCalledWith('bw_set_event_fee', { p_event_id: 'e1', p_expected: 1000, p_fee: 900 });
    expect(updateEvent).not.toHaveBeenCalled();
    expect(enqueueMutation).not.toHaveBeenCalled();
  });

  it('stale on a lineup save: no lineup write, no fee, no notice', async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    const res = await saveLineupEdit({ ...ctx, expectedFee: 1000 }, lineup, { fee: 900 });
    expect((res.error as any)?.stale).toBe(true);
    expect(saveEventLineup).not.toHaveBeenCalled();
    expect(updateEvent).not.toHaveBeenCalled();
    expect(calls.some(([k]) => k === 'delete')).toBe(false);
    expect(notifyEventMembersCreated).not.toHaveBeenCalled();
  });

  it('saved (1 row): the rest of the patch goes on without fee', async () => {
    const res = await saveEventFields('e1', { fee: 900, payment_status: 'pending' }, 'Wedding', 1000);
    expect(res).toEqual({ error: null });
    expect(updateEvent).toHaveBeenCalledWith('e1', { payment_status: 'pending' });
  });

  it('saved (1 row) with only the fee: no second write', async () => {
    const res = await saveEventFields('e1', { fee: 900 }, 'Wedding', 1000);
    expect(res).toEqual({ error: null });
    expect(updateEvent).not.toHaveBeenCalled();
  });

  it('saved on a lineup save: lineup written, event patch without fee', async () => {
    const res = await saveLineupEdit({ ...ctx, expectedFee: 1000 }, lineup, { fee: 900, payment_status: 'pending' });
    expect(res.error).toBeNull();
    expect(saveEventLineup).toHaveBeenCalled();
    expect(updateEvent).toHaveBeenCalledWith('e1', { payment_status: 'pending' });
  });

  it('a database without the function: the old unguarded update, fee included', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_set_event_fee' } });
    const res = await saveEventFields('e1', { fee: 900 }, 'Wedding', 1000);
    expect(res).toEqual({ error: null });
    expect(updateEvent).toHaveBeenCalledWith('e1', { fee: 900 });
  });

  it('no expected fee given (any other card): no check, as before', async () => {
    await saveEventFields('e1', { fee: 900 }, 'Wedding');
    expect(rpc).not.toHaveBeenCalled();
    expect(updateEvent).toHaveBeenCalledWith('e1', { fee: 900 });
  });

  it('offline: queued as before, unguarded', async () => {
    setOnline(false);
    const res = await saveEventFields('e1', { fee: 900 }, 'Wedding', 1000);
    expect(res).toEqual({ error: null, offline: true });
    expect(rpc).not.toHaveBeenCalled();
  });
});

/** Review M2 / M3 of #118(b). */
describe('the fee guard: a later failure, and the offline queue', () => {
  const lineup = [{ user_id: 'u1', fee: 800, status: 'pending' }];

  it('M2: the fee stored, then the follow-up write fails: the result carries the saved fee', async () => {
    updateEvent.mockResolvedValueOnce({ data: {}, error: new Error('boom') });
    const res = await saveEventFields('e1', { fee: 900, payment_status: 'pending' }, 'Wedding', 1000);
    expect(res.error?.message).toBe('boom');
    expect(res.feeSaved).toBe(900);
  });

  it('M2: the lineup write fails after the fee: the result carries the saved fee', async () => {
    saveEventLineup.mockResolvedValueOnce({ error: new Error('lineup failed') } as never);
    const res = await saveLineupEdit({ ...ctx, expectedFee: 1000 }, lineup, { fee: 900 });
    expect(res.error?.message).toBe('lineup failed');
    expect(res.feeSaved).toBe(900);
  });

  it('M2: stale or nothing stored: no feeSaved', async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    const res = await saveEventFields('e1', { fee: 900 }, 'Wedding', 1000);
    expect(res.feeSaved).toBeUndefined();
  });

  it('M3: offline, the queued update carries the expected fee', async () => {
    setOnline(false);
    await saveEventFields('e1', { fee: 900 }, 'Wedding', 1000);
    expect(enqueueMutation).toHaveBeenCalledWith('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000 });
  });

  it('M3: the call never answered (network error): queued with the expected fee', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    const res = await saveEventFields('e1', { fee: 900 }, 'Wedding', 1000);
    expect(res.offline).toBe(true);
    expect(enqueueMutation).toHaveBeenCalledWith('update_event', expect.objectContaining({ updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000, feeMaybeSent: true }));
  });

  it('a gateway error with no code may have been saved: queued and marked, never a second Save refused as changed elsewhere', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: '<html><h1>502 Bad Gateway</h1></html>' } });
    const res = await saveEventFields('e1', { fee: 900 }, 'Wedding', 1000);
    expect(res.offline).toBe(true);
    expect(enqueueMutation).toHaveBeenCalledWith('update_event', expect.objectContaining({ expectedFee: 1000, feeMaybeSent: true }));
  });

  it('L1: online, the fee already is this one (2): changed elsewhere, nothing else is written', async () => {
    rpc.mockResolvedValue({ data: 2, error: null });
    const res = await saveEventFields('e1', { fee: 900, notes: 'x' }, 'Wedding', 1000);
    expect((res.error as any)?.stale).toBe(true);
    expect(res.feeSaved).toBeUndefined();
    expect(updateEvent).not.toHaveBeenCalled();
    expect(enqueueMutation).not.toHaveBeenCalled();
  });

  it('L1: the same on a lineup save: no lineup write', async () => {
    rpc.mockResolvedValue({ data: 2, error: null });
    const res = await saveLineupEdit({ ...ctx, expectedFee: 1000 }, lineup, { fee: 900 });
    expect((res.error as any)?.stale).toBe(true);
    expect(saveEventLineup).not.toHaveBeenCalled();
    expect(updateEvent).not.toHaveBeenCalled();
  });

  it('M3: the call answered (1 row) and the next write lost the signal: the fee is not queued again', async () => {
    updateEvent.mockResolvedValueOnce({ data: {}, error: new Error('Failed to fetch') });
    const res = await saveEventFields('e1', { fee: 900, payment_status: 'pending' }, 'Wedding', 1000);
    expect(res.offline).toBe(true);
    const payload = enqueueMutation.mock.calls[0][1] as any;
    expect(payload.updates).toEqual({ payment_status: 'pending', _isPendingSync: true });
    expect(payload.expectedFee).toBeUndefined();
  });

  it('M3: a lineup save offline carries the expected fee with the lineup', async () => {
    setOnline(false);
    await saveLineupEdit({ ...ctx, expectedFee: 1000 }, lineup, { fee: 900 });
    const payload = enqueueMutation.mock.calls[0][1] as any;
    expect(payload.updates.fee).toBe(900);
    expect(payload.expectedFee).toBe(1000);
    expect(payload.extras.lineup).toEqual(lineup);
  });
});

