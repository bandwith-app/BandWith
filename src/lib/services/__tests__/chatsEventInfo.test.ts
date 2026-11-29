/**
 * P6 (28 Nov): the chat list loads each event chat's event type and date, so
 * a rehearsal chat gets the rehearsal colour (it showed as a gig) and a past
 * event can be desaturated.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Call = [string, ...unknown[]];
type Resolver = (table: string, calls: Call[]) => { data: unknown; error: unknown };

const h = vi.hoisted(() => ({
  resolve: (() => ({ data: null, error: null })) as Resolver,
  chains: [] as { table: string; calls: Call[] }[],
  rpc: vi.fn(),
  onInsert: null as null | ((payload: { new: { id: string } }) => Promise<void>),
}));

vi.mock('@/lib/supabase', () => {
  const chain = (table: string) => {
    const rec = { table, calls: [] as Call[] };
    h.chains.push(rec);
    const proxy: any = new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          if (prop === 'then') {
            const p = Promise.resolve(h.resolve(table, rec.calls));
            return p.then.bind(p);
          }
          return (...args: unknown[]) => {
            rec.calls.push([prop, ...args]);
            return proxy;
          };
        },
      },
    );
    return proxy;
  };
  const channel: any = {
    on: (_e: string, _f: unknown, cb: (p: { new: { id: string } }) => Promise<void>) => {
      h.onInsert = cb;
      return channel;
    },
    subscribe: () => channel,
  };
  const supabase = {
    from: (table: string) => chain(table),
    rpc: (...a: unknown[]) => h.rpc(...a),
    channel: () => channel,
    removeChannel: () => {},
  };
  return { supabase, getSafeUser: async () => ({ data: { user: { id: 'me', email: 'me@example.invalid' } } }) };
});
vi.mock('../notifications', () => ({ sendPushToUsers: vi.fn() }));

import { getChats } from '../chats';

beforeEach(() => {
  h.chains.length = 0;
});

const list = (events: { data: unknown; error: unknown }) => {
  h.resolve = (table, calls) => {
    const has = (m: string) => calls.some(([c]) => c === m);
    if (table === 'chat_participants') {
      return has('in')
        ? { data: [{ chat_id: 'ec', user_id: 'me' }, { chat_id: 'bc', user_id: 'me' }], error: null }
        : { data: [{ chat_id: 'ec' }, { chat_id: 'bc' }], error: null };
    }
    if (table === 'chats')
      return {
        data: [
          { id: 'ec', type: 'event', band_id: 'band-1', event_id: 'ev-1', name: 'Weekly rehearsal' },
          { id: 'bc', type: 'band', band_id: 'band-1', name: 'Hudson Horns' },
        ],
        error: null,
      };
    if (table === 'band_members') return { data: [{ band_id: 'band-1', role: 'admin' }], error: null };
    if (table === 'event_members') return { data: [], error: null };
    if (table === 'events') return events;
    return { data: [], error: null };
  };
  return getChats();
};

describe('getChats: the event of an event chat', () => {
  it('carries the event type, status, dates and repeat rule', async () => {
    const ev = { id: 'ev-1', event_type: 'rehearsal', status: 'CONFIRMED', event_date: '2026-12-01', date: null, is_recurring: true, recurrence_rule: { frequency: 'weekly' } };
    const { data } = await list({ data: [ev], error: null });
    const chat = data!.find((c) => c.id === 'ec')!;
    expect(chat.event).toMatchObject({ event_type: 'rehearsal', event_date: '2026-12-01', is_recurring: true });
    expect(data!.find((c) => c.id === 'bc')!.event).toBeUndefined();
    // One batch for every event chat, only the columns members may read.
    const q = h.chains.filter((c) => c.table === 'events');
    expect(q).toHaveLength(1);
    const select = q[0].calls.find(([m]) => m === 'select')!;
    expect(String(select[1])).not.toMatch(/fee|client/);
    expect(q[0].calls).toContainEqual(['in', 'id', ['ev-1']]);
  });

  it('a failed event lookup keeps the list (the chat shows as before)', async () => {
    const { data, error } = await list({ data: null, error: new Error('Failed to fetch') });
    expect(error).toBeNull();
    expect(data!.map((c) => c.id).sort()).toEqual(['bc', 'ec']);
    expect(data!.find((c) => c.id === 'ec')!.event).toBeUndefined();
  });
});
