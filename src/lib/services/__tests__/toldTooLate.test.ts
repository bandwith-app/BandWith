// @vitest-environment jsdom
/**
 * Review of walk 11, 7: notices kept while the app was closed or had no signal, and sent past midnight. The phone's
 * date alone dropped them, and nobody knew. Sent while the day may still be on where the band is; really over, who
 * wrote them is told.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type FakeDb } from '@/lib/__tests__/fakeDb';

const server = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: (t: string) => server.db.from(t), rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));
const notify = vi.hoisted(() => vi.fn(async (_rows: { user_id: string }[], _o?: unknown): Promise<{ error: unknown }> => ({ error: null })));
vi.mock('../notifications', async (orig) => ({ ...(await orig<typeof import('../notifications')>()), createBulkNotifications: notify, createNotification: vi.fn() }));

import { tellLockedInNow, tellPollNow } from '../rehearsalPolls';

const ymd = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const said: string[] = [];
const listen = (e: Event) => void said.push((e as CustomEvent).detail.message);
beforeEach(() => { said.length = 0; notify.mockClear(); window.addEventListener('bw:toast', listen); });
afterEach(() => window.removeEventListener('bw:toast', listen));
const told = () => notify.mock.calls.flatMap(([rows]) => rows.map((r) => r.user_id));

const on = (day: string) => {
  server.db = fakeDb({
    events: [{ id: 'e1', title: 'Extra rehearsal', band_id: 'b1', event_date: day, start_time: '20:00', end_time: '22:00', status: 'rehearsal' }],
    event_members: [{ id: 'm1', event_id: 'e1', user_id: 'sam', status: 'pending' }],
    band_members: [{ id: 'bm1', band_id: 'b1', user_id: 'sam', is_active: true }],
    rehearsal_polls: [{ id: 'p1', band_id: 'b1', title: 'Extra rehearsal', status: 'polling' }],
    rehearsal_poll_options: [{ id: 'o1', poll_id: 'p1', proposed_date: day }],
    rehearsal_poll_votes: [],
    rehearsal_poll_unavailable: [],
  });
};

describe.each([
  ['a rehearsal locked in', () => tellLockedInNow({ pollId: 'p1', eventId: 'e1', bandId: 'b1', adminId: 'me', to: ['sam'] } as Parameters<typeof tellLockedInNow>[0])],
  ['a poll published', () => tellPollNow({ pollId: 'p1', bandId: 'b1', adminId: 'me', title: 'Extra rehearsal' } as Parameters<typeof tellPollNow>[0])],
])('%s', (_name, tell) => {
  it('the day may still be on where the band is: told', async () => {
    on(ymd(-1));
    expect(await tell()).toEqual({ error: null });
    expect(told()).toEqual(['sam']);
    expect(said).toEqual([]);
  });
  it('really over: nobody is, and it says so', async () => {
    on(ymd(-3));
    expect(await tell()).toEqual({ error: null });
    expect(told()).toEqual([]);
    expect(said).toEqual(['Nobody was notified about "Extra rehearsal": its date has passed.']);
  });
});
