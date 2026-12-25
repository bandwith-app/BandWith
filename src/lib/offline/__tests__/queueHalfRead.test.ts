import { expect, it, vi } from 'vitest';

// Review of the offline work, Dec 24: what waits is stored in two lists. The gig's list couldn't be
// read for a moment: its expense looked like one of a gig that no longer exists, and was given up.
const st = vi.hoisted(() => ({ m: new Map<string, unknown>(), unreadable: null as string | null }));
vi.mock('../storage', async (orig) => {
  const get = async (k: string) => structuredClone(st.m.get(k) ?? null);
  const strict = async (k: string) => {
    if (st.unreadable === k) {
      st.unreadable = null; // the next read is fine
      throw new Error('unreadable');
    }
    return get(k);
  };
  return {
    ...(await orig<object>()),
    // As the real one: a read that fails answers null.
    getOfflineItem: async (k: string) => strict(k).catch(() => null),
    getOfflineItemOrThrow: strict,
    setOfflineItem: async (k: string, v: unknown) => {
      st.m.set(k, structuredClone(v));
      return true;
    },
    removeOfflineItem: async (k: string) => void st.m.delete(k),
    listOfflineKeys: async (p: string) => [...st.m.keys()].filter((k) => k.startsWith(p)),
  };
});
vi.mock('@/lib/supabase', async () => (await import('./keptStore')).supabaseMock());
import { getOfflineQueueKey, KEPT_QUEUE_PREFIX, processSyncQueue, setOfflineQueueUser } from '../syncQueue';

it('the list with the gig can’t be read for a moment: its expense waits, it isn’t given up', async () => {
  setOfflineQueueUser('me');
  await new Promise((r) => setTimeout(r, 20));
  const [main, kept] = [getOfflineQueueKey('me'), `${KEPT_QUEUE_PREFIX}me`];
  st.m.set(main, [{ id: 'c', type: 'create_event', timestamp: 1, retryCount: 0, payload: { clientId: 'x', tempId: 'offline_1', eventData: { title: 'Rooftop Session', created_by: 'me' } } }]);
  const expense = [{ id: 'e', type: 'add_expense', timestamp: 2, retryCount: 0, payload: { eventId: 'offline_1', words: 'Parking: $40', row: { id: 'r1', event_id: 'offline_1' } } }];
  st.m.set(kept, expense);
  st.unreadable = main;
  const out = await processSyncQueue(undefined, { force: true });
  expect(st.unreadable).toBeNull();
  expect(out.droppedMutations).toEqual([]);
  expect(st.m.get(main)).toHaveLength(1);
  expect(st.m.get(kept)).toEqual(expense);
});
