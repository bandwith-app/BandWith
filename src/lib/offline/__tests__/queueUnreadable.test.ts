import { expect, it, vi } from 'vitest';

// Main session, Dec 24: a device whose storage broke for good kept its changes and never sent them. That
// can't be a silent wait: how many there are is still said, though they can't be read.
const st = vi.hoisted(() => ({ m: new Map<string, unknown>(), broken: false }));
vi.mock('../storage', async (orig) => {
  const strict = async (k: string) => {
    if (st.broken) throw new Error('unreadable');
    return structuredClone(st.m.get(k) ?? null);
  };
  return {
    ...(await orig<object>()),
    getOfflineItem: async (k: string) => strict(k).catch(() => null),
    getOfflineItemOrThrow: strict,
    setOfflineItem: async (k: string, v: unknown) => (st.m.set(k, structuredClone(v)), true),
    removeOfflineItem: async (k: string) => void st.m.delete(k),
    listOfflineKeys: async () => [],
  };
});
vi.mock('@/lib/supabase', async () => (await import('./keptStore')).supabaseMock());
import { enqueueMutation, setOfflineQueueUser, subscribeToSyncQueue, unreadableWaiting } from '../syncQueue';

it('the storage breaks with a change waiting: it is still counted, and told apart', async () => {
  setOfflineQueueUser('me');
  let count = -1;
  const off = subscribeToSyncQueue((n) => void (count = n));
  await enqueueMutation('add_expense', { eventId: 'g1', words: 'Parking: $40', row: { id: 'r1' } }, undefined, { owner: 'me' });
  await vi.waitFor(() => expect(count).toBe(1));
  expect(await unreadableWaiting()).toBe(0);
  st.broken = true;
  expect(await unreadableWaiting()).toBe(1);
  let seen = -1;
  const off2 = subscribeToSyncQueue((n) => void (seen = n));
  await vi.waitFor(() => expect(seen).toBe(1));
  off();
  off2();
});
