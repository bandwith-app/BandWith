// @vitest-environment jsdom
// Review M3 of 12-20 #118(b): an offline fee edit replays through bw_set_event_fee,
// over the fee it was made on. Another admin changed it meanwhile: the fee is dropped
// ("Not saved", "Changed elsewhere"), the rest of the change still goes through.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: [] as Array<{ name: string; args: any }>,
  rpcResult: { data: 1 as unknown, error: null as unknown },
  updateEvent: vi.fn(),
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

  it('changed elsewhere (0 rows): the fee is dropped and reported, the rest still saves', async () => {
    mocks.rpcResult = { data: 0, error: null };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, payment_status: 'pending', _isPendingSync: true }, expectedFee: 1000 });
    const res = await q.processSyncQueue();
    expect(mocks.updateEvent).toHaveBeenCalledWith('e1', { payment_status: 'pending' });
    expect(res.dropped).toBe(1);
    expect(res.droppedMutations[0].reason).toBe('refused');
    expect(res.droppedMutations[0].error).toBe('Changed elsewhere. Reload to see the latest.');
    expect((res.droppedMutations[0].mutation.payload as any).updates).toEqual({ fee: 900 });
    // Nothing is left to try again.
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('only the fee, changed elsewhere: no plain update at all', async () => {
    mocks.rpcResult = { data: 0, error: null };
    await q.enqueueMutation('update_event', { eventId: 'e1', updates: { fee: 900, _isPendingSync: true }, expectedFee: 1000 });
    const res = await q.processSyncQueue();
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    expect(res.dropped).toBe(1);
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
});
