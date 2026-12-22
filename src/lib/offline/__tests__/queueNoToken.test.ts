// @vitest-environment jsdom
// Third review of train 4: the app opened on the stored session while its token could not be renewed. A
// pass then went out as nobody, and the server's refusal dropped an invite answer kept on the phone.
import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ session: null as null | { user: { id: string } }, answer: vi.fn(), endsWith: false }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({}),
    rpc: async () => ({ data: [], error: null }),
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getSession: async () => ({ data: { session: h.session }, error: null }),
    },
  },
}));
vi.mock('@/lib/services/events', async (orig) => ({ ...(await orig<object>()), answerOwnInvite: h.answer }));
import * as q from '../syncQueue';

const A = { user: { id: 'A' } };
const refused = { data: null, error: { code: '42501', message: 'permission denied for function bw_answer_own_invite' } };
const keepAnswer = () =>
  q.enqueueMutation('rsvp', { eventId: 'e1', membershipId: 'm1', status: 'confirmed', date: '2027-01-23', startTime: '20:00', requestId: 'r1', seenAt: null, own: [] });

beforeEach(async () => {
  localStorage.clear();
  h.answer.mockReset().mockResolvedValue(refused);
  h.session = null;
  q.setOfflineQueueUser('A');
  await q.clearOfflineQueue('A');
  await keepAnswer();
});

it('no token yet: nothing is sent, the answer stays; with it, the pass goes', async () => {
  expect((await q.processSyncQueue()).droppedMutations).toEqual([]);
  expect(h.answer).not.toHaveBeenCalled();
  expect(await q.getPendingMutations()).toHaveLength(1);
  h.session = A;
  await q.processSyncQueue();
  expect(h.answer).toHaveBeenCalledTimes(1);
});

it('the token ends during the pass: the refusal is not the answer’s', async () => {
  h.session = A;
  h.answer.mockImplementation(async () => { h.session = null; return refused; });
  expect((await q.processSyncQueue()).droppedMutations).toEqual([]);
  expect(await q.getPendingMutations()).toHaveLength(1);
});

it('refused with the token: said, as before', async () => {
  h.session = A;
  expect((await q.processSyncQueue()).droppedMutations).toHaveLength(1);
});
