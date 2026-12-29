// @vitest-environment jsdom
// Tenth walk J1: a gig made from a quote keeps the client's e-mail, phone and company. createEvent listed its
// columns and dropped them, so this goes through the real one: online, from the offline queue, and on the demo.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({ sent: [] as { table: string; m: string; a: unknown[] }[], client: null as any }));
const recorder = (table: string) => {
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (res: (v: unknown) => void, rej: (e: unknown) => void) => Promise.resolve({ data: { id: 'e1' }, error: null }).then(res, rej);
      return (...a: unknown[]) => {
        mocks.sent.push({ table, m: String(prop), a });
        return q;
      };
    },
  });
  return q;
};
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (t: string) => (mocks.client ? mocks.client.from(t) : recorder(t)),
    rpc: async () => ({ data: null, error: null }),
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
  getSafeUser: async () => ({ data: { user: { id: 'u1' } } }),
}));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => 'id-1' }));
vi.mock('@/lib/services/notifications', () => ({ notifyEventMembersCreated: vi.fn(), notifyEventMembersRemoved: vi.fn() }));

import { createEvent } from '../events';
import { createDemoClient } from '@/lib/demo/demoClient';
import { DEMO_USER } from '@/lib/demo/seed';

const contacts = { client_email: 'events@aurora.example', client_phone: '+1 212 555 0148', client_company: 'Aurora Events' };
const gig = { band_id: 'b1', title: 'Anniversary', status: 'tentative' as const, client_name: 'Maria Lopez', ...contacts };
const eventInsert = () => mocks.sent.find((s) => s.table === 'events' && s.m === 'insert')!.a[0];

beforeEach(() => {
  mocks.sent.length = 0;
  mocks.client = null;
  localStorage.clear();
});

describe('J1: createEvent and the client’s contacts', () => {
  it('sends them, gives them back to whoever made the gig, and never asks the row for them', async () => {
    const { data } = await createEvent(gig);
    expect(eventInsert()).toMatchObject(contacts);
    expect(data).toMatchObject(contacts);
    // Members have no column grant on these (081): the insert's returned row names the public columns only.
    const asked = mocks.sent.find((s) => s.table === 'events' && s.m === 'select')!.a[0] as string;
    expect(asked).not.toMatch(/client_/);
  });

  it('a gig with none names none of the three', async () => {
    await createEvent({ band_id: 'b1', title: 'Club night', client_email: '', client_phone: undefined });
    for (const col of Object.keys(contacts)) expect(eventInsert()).not.toHaveProperty(col);
  });

  it('a gig that waited for the signal is sent with them', async () => {
    const q = await import('@/lib/offline/syncQueue');
    q.setOfflineQueueUser('u1');
    await q.enqueueMutation('create_event', { eventData: { ...gig, id: 'offline_ev_1', _tempId: 'offline_ev_1' }, clientId: '22222222-2222-4222-8222-222222222222' }, 'offline_ev_1');
    expect((await q.processSyncQueue()).synced).toBe(1);
    expect(eventInsert()).toMatchObject(contacts);
  });

  it('on the demo the stored gig has them', async () => {
    const demo = createDemoClient() as any;
    mocks.client = demo;
    const { data: mine } = await demo.from('band_members').select('*').eq('role', 'admin').eq('user_id', DEMO_USER.id);
    const { data, error } = await createEvent({ ...gig, band_id: mine[0].band_id });
    expect(error).toBeNull();
    expect((await demo.from('events').select('*').eq('id', data!.id).single()).data).toMatchObject(contacts);
  });
});
