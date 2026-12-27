import { beforeEach, expect, it, vi } from 'vitest';

// Dec 27: a change of a kind this version doesn't know (a tab still open on it after an update, the site
// put back to it) was dropped at the first pass, the sign-out's too, where nobody was even told.
const srv = vi.hoisted(() => ({ saved: [] as string[] }));
vi.mock('@/lib/supabase', async () => (await import('./keptStore')).supabaseMock());
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<object>()),
  updateEvent: async (id: string) => {
    srv.saved.push(id);
    return { data: { id }, error: null };
  },
}));
import { getOfflineQueueKey, getPendingMutations, KEPT_QUEUE_PREFIX, processSyncQueue, sendQueueBeforeSignOut, setOfflineQueueUser } from '../syncQueue';

const [main, kept] = [getOfflineQueueKey('me'), `${KEPT_QUEUE_PREFIX}me`];
const put = (key: string, list: object[]) => localStorage.setItem(key, JSON.stringify(list));
const at = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const newer = { id: 'n', type: 'swap_rooms', timestamp: 1, retryCount: 0, payload: { eventId: 'g1', room: 'B' } };
const title = { id: 'm', type: 'update_event', timestamp: 2, retryCount: 0, payload: { eventId: 'g1', updates: { title: 'Rooftop Session' } } };

beforeEach(async () => {
  localStorage.clear();
  srv.saved = [];
  setOfflineQueueUser('me');
  await new Promise((r) => setTimeout(r, 20));
});

it('signing out: it stays on the device as it was, and what this version knows is sent', async () => {
  put(main, [title]);
  put(kept, [newer]);
  await sendQueueBeforeSignOut();
  expect(srv.saved).toEqual(['g1']);
  expect(at(main)).toEqual([]);
  expect(at(kept)).toEqual([newer]);
});

it('however many times it is tried, by hand too: not given up, not said as failed, still counted as waiting', async () => {
  put(kept, [newer]);
  for (let i = 0; i < 6; i++) {
    expect(await processSyncQueue(undefined, { force: true })).toMatchObject({ synced: 0, failed: 0, dropped: 0, droppedMutations: [] });
  }
  expect(await getPendingMutations()).toEqual([newer]);
});

it('written back, it goes to the list that the version before this one doesn’t read: that one would drop it', async () => {
  put(main, [newer, title]);
  await processSyncQueue();
  expect(at(main)).toEqual([]);
  expect(at(kept)).toEqual([newer]);
});
