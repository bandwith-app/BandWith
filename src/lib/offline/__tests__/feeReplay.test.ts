// @vitest-environment jsdom
// Review M3 of 12-20 #118(b): an offline fee edit replays through bw_set_event_fee,
// over the fee it was made on. Another admin changed it meanwhile: the whole entry is
// refused ("Not saved", "Changed elsewhere"), nothing of it is written (12-21 H1).
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: [] as Array<{ name: string; args: any }>,
  rpcResult: { data: 1 as unknown, error: null as unknown },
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
      mocks.rpc.push({ name, args });
      return name === 'bw_set_event_fee' ? mocks.rpcResult : { data: 1, error: null };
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
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => 'id-1' }));
vi.mock('@/lib/services/eventTasks', () => ({ syncEventTasks: vi.fn(async () => ({ error: null })), withTaskClientIds: (d: unknown) => d }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));
vi.mock('@/lib/services/notifications', () => ({ notifyEventMembersCreated: vi.fn(), notifyEventMembersRemoved: vi.fn() }));

let q: typeof import('@/lib/offline/syncQueue');
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  mocks.rpc.length = 0;
  mocks.rpcResult = { data: 1, error: null };
  mocks.replayExtras.mockReset();
  mocks.replayExtras.mockResolvedValue([]);
  mocks.updateEvent.mockReset();
  mocks.updateEvent.mockResolvedValue({ data: {}, error: null });
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('u1');
});

const feeCalls = () => mocks.rpc.filter((c) => c.name === 'bw_set_event_fee');

describe('offline fee edit replay (bw_set_event_fee)', () => {
  it('goes through the guarded function over the fee it was made on, not as a plain update', async () => {
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    const res = await q.processSyncQueue();
    expect(res.synced).toBe(1);
    expect(res.dropped).toBe(0);
    expect(feeCalls()).toEqual([{ name: 'bw_set_event_fee', args: { p_event_id: 'e1', p_expected: 1000, p_fee: 900 } }]);
    expect(mocks.updateEvent).toHaveBeenCalledTimes(1);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { payment_status: 'pending' });
  });

  it('changed elsewhere (0 rows): the whole entry is refused and reported, nothing of it is written (H1)', async () => {
    mocks.rpcResult = { data: 0, error: null };
    const extras = { lineup: [{ user_id: 'm1', status: 'confirmed' }] };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', internal_notes: 'n', _isPendingSync: true }, expectedFee: 1000, extras });
    const res = await q.processSyncQueue();
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    expect(mocks.replayExtras).not.toHaveBeenCalled();
    expect(res.dropped).toBe(1);
    expect(res.droppedMutations).toHaveLength(1);
    expect(res.droppedMutations[0].reason).toBe('refused');
    expect(res.droppedMutations[0].error).toBe('Changed elsewhere. Reload to see the latest.');
    expect((res.droppedMutations[0].mutation.payload as any).updates.fee).toBe(900);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('only the fee, changed elsewhere: no plain update at all', async () => {
    mocks.rpcResult = { data: 0, error: null };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000 });
    const res = await q.processSyncQueue();
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    expect(res.dropped).toBe(1);
  });

  it('a refusal is reported exactly once, even with other writes queued after it (M2)', async () => {
    mocks.rpcResult = { data: 0, error: null };
    mocks.updateEvent.mockResolvedValue({ data: null, error: { message: 'constraint', code: '23514' } });
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    await q.enqueueMutation('update_event', { eventId: 'e2', updates: { title: 'x', _isPendingSync: true } });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations.filter((d) => d.reason === 'refused')).toHaveLength(1);
    expect(mocks.updateEvent).not.toHaveBeenCalledWith('e1', expect.anything());
  });

  it('a fee entry that failed holds later entries of the same event, not other events (L5)', async () => {
    mocks.rpcResult = { data: null, error: { message: 'boom', code: '500' } };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000 });
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 800, _isPendingSync: true }, expectedFee: 1000 });
    await q.enqueueMutation('update_event', { eventId: 'e2', updates: { title: 'other', _isPendingSync: true } });
    await q.processSyncQueue();
    expect(feeCalls()).toHaveLength(1);
    expect(mocks.updateEvent).toHaveBeenCalledTimes(1);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e2', { title: 'other' });
    expect(await q.getPendingMutations()).toHaveLength(2);
  });

  it('a fee entry still in its backoff holds later entries of the same event (L5)', async () => {
    mocks.rpcResult = { data: null, error: { message: 'boom', code: '500' } };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000 });
    await q.processSyncQueue();
    expect(feeCalls()).toHaveLength(1);
    mocks.rpcResult = { data: 1, error: null };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 800, _isPendingSync: true }, expectedFee: 900 });
    await q.processSyncQueue();
    expect(feeCalls()).toHaveLength(1);
  });

  it('the fee stored but the next write failed: the retry does not send the fee again', async () => {
    mocks.updateEvent.mockResolvedValueOnce({ data: null, error: { message: 'constraint', code: '23514' } });
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    await q.processSyncQueue();
    const left = (await q.getPendingMutations()) as any[];
    expect(left).toHaveLength(1);
    expect(left[0].payload.updates.fee).toBeUndefined();
    expect(left[0].payload.expectedFee).toBeUndefined();
    expect(feeCalls()).toHaveLength(1);
  });

  it('an update queued before this (no expected fee) replays as it always did', async () => {
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true } });
    await q.processSyncQueue();
    expect(feeCalls()).toHaveLength(0);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { fee: 900 });
  });

  it('2 (the fee is already there) on an entry never sent: refused whole, another admin saved it (L1)', async () => {
    mocks.rpcResult = { data: 2, error: null };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 1200, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    const res = await q.processSyncQueue();
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    expect(res.droppedMutations.map((d) => d.reason)).toEqual(['refused']);
    expect(res.droppedMutations[0].error).toBe('Changed elsewhere. Reload to see the latest.');
  });

  const lost = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };

  it.each([1, 2])('the reply to the fee call is lost, the replay gets %i: the rest is saved (M3, L1)', async (answer) => {
    mocks.rpcResult = lost;
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    await q.processSyncQueue();
    const left = (await q.getPendingMutations()) as any[];
    expect(left).toHaveLength(1);
    expect(left[0].payload).toMatchObject({ expectedFee: 1000, feeMaybeSent: true, updates: { fee: 900 } });
    expect(mocks.updateEvent).not.toHaveBeenCalled();

    mocks.rpcResult = { data: answer, error: null };
    const res = await q.processSyncQueue();
    expect(res.synced).toBe(1);
    expect(res.dropped).toBe(0);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { payment_status: 'pending' });
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('the server answered with its own error (nothing was saved): no mark, so the same fee saved by someone else is refused', async () => {
    mocks.rpcResult = { data: null, error: { code: 'PGRST003', message: 'Timed out acquiring connection from connection pool.' } };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    await q.processSyncQueue();
    const [left] = (await q.getPendingMutations()) as any[];
    expect(left.payload).toMatchObject({ expectedFee: 1000, updates: { fee: 900 } });
    expect(left.payload.feeMaybeSent).toBeUndefined();

    mocks.rpcResult = { data: 2, error: null };
    const res = await q.processSyncQueue();
    expect(res.dropped).toBe(1);
    expect(mocks.updateEvent).not.toHaveBeenCalled();
  });

  it('the app is killed mid-pass, after the fee was saved: the next start saves the rest, it does not refuse its own fee', async () => {
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    // The next write never comes back, and the app goes with the pass still running.
    let reached: () => void = () => {};
    const atUpdate = new Promise<void>((r) => (reached = r));
    mocks.updateEvent.mockImplementationOnce(() => { reached(); return new Promise(() => {}); });
    void q.processSyncQueue();
    await atUpdate;

    vi.resetModules();
    q = await import('@/lib/offline/syncQueue');
    q.setOfflineQueueUser('u1');
    mocks.updateEvent.mockClear();
    mocks.rpcResult = { data: 2, error: null };
    const res = await q.processSyncQueue();
    expect(res.dropped).toBe(0);
    expect(res.synced).toBe(1);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { payment_status: 'pending' });
  });

  it('a gateway error with no code may have been saved too: the counted retry accepts its own fee', async () => {
    mocks.rpcResult = { data: null, error: { message: '<html><h1>502 Bad Gateway</h1></html>' } };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    await q.processSyncQueue();
    mocks.rpcResult = { data: 2, error: null };
    const res = await q.processSyncQueue(undefined, { force: true });
    expect(res.dropped).toBe(0);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { payment_status: 'pending' });
  });

  it('marked before, then a server error with a code: the mark stays (the first call may have been saved)', async () => {
    mocks.rpcResult = lost;
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000 });
    await q.processSyncQueue();
    mocks.rpcResult = { data: null, error: { code: 'PGRST003', message: 'Timed out acquiring connection from connection pool.' } };
    await q.processSyncQueue();
    const [left] = (await q.getPendingMutations()) as any[];
    expect(left.payload.feeMaybeSent).toBe(true);
  });

  it('a lost reply, then the next write fails: the stored fee and its mark leave the entry', async () => {
    mocks.rpcResult = lost;
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    await q.processSyncQueue();
    mocks.rpcResult = { data: 2, error: null };
    mocks.updateEvent.mockResolvedValueOnce({ data: null, error: { message: 'constraint', code: '23514' } });
    await q.processSyncQueue();
    const [left] = (await q.getPendingMutations()) as any[];
    expect(left.payload.updates.fee).toBeUndefined();
    expect(left.payload.expectedFee).toBeUndefined();
    expect(left.payload.feeMaybeSent).toBeUndefined();
  });

  it('given up after the 5th failure: dropped as max_retries, then the held entries of the event run (L3)', async () => {
    mocks.rpcResult = { data: null, error: { message: 'boom', code: '500' } };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000 });
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { title: 'held', _isPendingSync: true } });
    for (let i = 1; i < q.MAX_RETRIES; i++) {
      const res = await q.processSyncQueue(undefined, { force: true });
      expect(res.dropped).toBe(0);
    }
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    const last = await q.processSyncQueue(undefined, { force: true });
    expect(last.droppedMutations.map((d) => d.reason)).toEqual(['max_retries']);
    expect((last.droppedMutations[0].mutation.payload as any).updates.fee).toBe(900);
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { title: 'held' });
    expect(await q.getPendingMutations()).toEqual([]);
  });
});
