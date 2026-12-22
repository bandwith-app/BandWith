// @vitest-environment jsdom
// Final audit of the offline queue (12-22), M1: a gig change refused or given up was put in "Not saved"
// only by the app-wide pass. In the sign-out's, "Send now"'s or "Try again"'s it was in no list at all.
import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ status: 'confirmed', updateEvent: vi.fn(), createEvent: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => {
      const q: any = new Proxy({}, {
        get: (_t, p) => (p === 'then' ? (r: any) => Promise.resolve({ data: [], error: null }).then(r) : p === 'maybeSingle' ? async () => ({ data: { id: 'e1', status: m.status }, error: null }) : () => q),
      });
      return q;
    },
    rpc: async () => ({ data: 1, error: null, status: 200 }),
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: m.createEvent, updateEvent: m.updateEvent, deleteEvent: vi.fn(), createPersonalGig: vi.fn(), updatePersonalGig: vi.fn(),
}));
import * as q from '../syncQueue';
import { setEventTitles } from '../droppedEventChange';
import { keepRefused, LIVE_REFUSED_EVENT, readRefusedLiveOps, REFUSED_LIMIT } from '@/lib/liveOutbox';
import { getOfflineItem, setOfflineItem } from '../storage';

const KEY = 'bw:offline_queue:u1';
const refusal = { data: null, error: Object.assign(new Error('not allowed'), { code: '42501' }) };
const signOut = () => q.takeQueueForSignOut('u1');
const edit = (updates: object, more: object = {}) => q.enqueueMutation('update_event', { eventId: 'e1', updates, ...more });
/** Its next refusal is the last one. */
const lastTry = async () => {
  const items = (await getOfflineItem<any[]>(KEY))!;
  await setOfflineItem(KEY, items.map((x) => ({ ...x, retryCount: q.MAX_RETRIES - 1, nextRetryAt: undefined })));
};

beforeEach(async () => {
  localStorage.clear();
  m.status = 'confirmed';
  m.updateEvent.mockReset().mockResolvedValue({ data: { id: 'e1' }, error: null });
  m.createEvent.mockReset().mockResolvedValue(refusal);
  setEventTitles((id) => (id === 'e1' ? 'Friday at The Loft' : undefined));
  q.setOfflineQueueUser('u1');
  await q.clearOfflineQueue('u1');
});

it('signing out, the gig was cancelled meanwhile: in "Not saved", with its name and why', async () => {
  m.status = 'cancelled';
  await edit({ start_time: '21:00' }, { editedAs: 'gig' });
  await signOut();
  expect(readRefusedLiveOps('u1')).toMatchObject([{ kind: 'eventChange', title: 'Friday at The Loft', reason: 'cancelled' }]);
  expect(await q.getPendingMutations()).toEqual([]);
});

it('signing out, refused for the last time: an edit, a new gig', async () => {
  m.updateEvent.mockResolvedValue(refusal);
  await edit({ start_time: '21:00' });
  await q.enqueueMutation('create_event', { eventData: { id: 'offline_ev_1', title: 'Pier 17' }, memberIds: [] }, 'offline_ev_1');
  await lastTry();
  await signOut();
  expect(readRefusedLiveOps('u1')).toMatchObject([{ action: 'update', title: 'Friday at The Loft' }, { action: 'create', title: 'Pier 17' }]);
});

it('the app closed before the queue was written: the same refusal is kept once', async () => {
  m.updateEvent.mockResolvedValue(refusal);
  await edit({ start_time: '21:00' });
  await lastTry();
  const before = await getOfflineItem(KEY);
  await q.processSyncQueue();
  await setOfflineItem(KEY, before);
  await q.processSyncQueue();
  expect(readRefusedLiveOps('u1')).toHaveLength(1);
});

it('no room in "Not saved": the change waits on the phone, the later ones behind it, and it is said', async () => {
  const said = vi.fn();
  window.addEventListener(LIVE_REFUSED_EVENT, said as EventListener);
  for (let i = 0; i < REFUSED_LIMIT; i++) keepRefused('u1', { kind: 'gigSetlist', eventId: `x${i}`, setlistId: 's', songs: [], reason: 'changed' });
  said.mockClear();
  m.updateEvent.mockResolvedValue(refusal);
  await edit({ start_time: '21:00' });
  await lastTry();
  await edit({ start_time: '22:00' });
  const r = await q.processSyncQueue();
  window.removeEventListener(LIVE_REFUSED_EVENT, said as EventListener);
  expect(r.droppedMutations).toEqual([]);
  expect((await q.getPendingMutations()).map((x) => x.payload.updates.start_time)).toEqual(['21:00', '22:00']);
  expect(m.updateEvent).toHaveBeenCalledTimes(1);
  expect(said.mock.calls.map((c) => (c[0] as CustomEvent).detail.full)).toContain(true);
});
