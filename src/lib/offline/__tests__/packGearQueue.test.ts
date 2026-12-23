// @vitest-environment jsdom
/**
 * A gig's gear ticked with no signal (310): it waits on the phone, only how it is now is sent,
 * with how long ago it was tapped, and one the server refuses is given up at once.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const server = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: { rpc: server.rpc, from: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

let q: typeof import('@/lib/offline/syncQueue');
beforeEach(async () => {
  localStorage.clear();
  server.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  vi.resetModules();
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('me');
});
const tick = (itemId: string, packed: boolean, agoMs = 0) => q.enqueueMutation('pack_gear', { gigId: 'e1', itemId, packed, at: Date.now() - agoMs });
const sent = () => server.rpc.mock.calls.filter(([fn]) => fn === 'bw_pack_gear').map(([, a]) => a);

describe('gear ticked with no signal', () => {
  it('ticked, then unticked: one change, the last one; another item keeps its own', async () => {
    await tick('i1', true);
    await tick('i2', true);
    await tick('i1', false, 60_000);
    expect(await q.getPendingMutations()).toHaveLength(2);
    const res = await q.processSyncQueue();
    expect(res).toMatchObject({ synced: 2, dropped: 0 });
    expect(sent().map((a) => [a.p_inventory_id, a.p_packed])).toEqual([['i2', true], ['i1', false]]);
    expect(sent()[1].p_ago_ms).toBeGreaterThanOrEqual(60_000);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('still no signal: it waits, however often it is tried', async () => {
    server.rpc.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
    await tick('i1', true);
    for (let i = 0; i < q.MAX_RETRIES + 2; i++) await q.processSyncQueue();
    expect(await q.getPendingMutations()).toHaveLength(1);
  });

  it('off the gig meanwhile: refused, given up at once', async () => {
    server.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'not on the lineup' } });
    await tick('i1', true);
    const res = await q.processSyncQueue();
    expect(res.dropped).toBe(1);
    expect(await q.getPendingMutations()).toEqual([]);
  });
});
