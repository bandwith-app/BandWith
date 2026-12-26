/**
 * The chat list counted a new member's (or a musician put on the gig later)
 * whole history as unread: a row with nothing read yet counts from the day
 * they joined the band, or were put on the lineup.
 */
import { describe, it, expect, vi } from 'vitest';

type Call = [string, ...unknown[]];
const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], counts: {} as Record<string, unknown[]> }));

vi.mock('@/lib/supabase', () => {
  const data = (table: string, calls: Call[]) => {
    const has = (m: string) => calls.some(([x]) => x === m);
    if (table === 'chat_participants') return { data: h.rows, error: null };
    if (table === 'chats')
      return {
        data: [
          { id: 'band', type: 'band', band_id: 'b1', name: 'The Band' },
          { id: 'gig', type: 'event', band_id: 'b1', event_id: 'g1', name: 'Rooftop' },
          { id: 'mine', type: 'band', band_id: 'b2', name: 'Read already' },
        ],
        error: null,
      };
    if (table === 'band_members')
      return { data: [{ band_id: 'b1', role: 'member', joined_at: '2026-12-01T10:00:00Z' }, { band_id: 'b2', role: 'member', joined_at: '2026-01-01T10:00:00Z' }], error: null };
    if (table === 'event_members') return { data: [{ event_id: 'g1', status: 'confirmed', created_at: '2026-12-20T18:00:00Z' }], error: null };
    if (table === 'messages' && has('limit')) return { data: [], error: null };
    if (table === 'messages') {
      const chat = calls.find(([m, col]) => m === 'eq' && col === 'chat_id')![2] as string;
      h.counts[chat] = calls.filter(([m]) => m === 'gt').map(([, , since]) => since);
      return { count: 0, data: null, error: null };
    }
    return { data: [], error: null };
  };
  const chain = (table: string) => {
    const calls: Call[] = [];
    const proxy: any = new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          if (prop === 'then') {
            const p = Promise.resolve(data(table, calls));
            return p.then.bind(p);
          }
          return (...args: unknown[]) => {
            calls.push([prop, ...args]);
            return proxy;
          };
        },
      },
    );
    return proxy;
  };
  return {
    supabase: { from: chain, rpc: async () => ({ data: [], error: null }), channel: () => ({}), removeChannel: () => {} },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});

import { getChats } from '../chats';

describe('the chat list’s unread for a row with nothing read', () => {
  it('counts from the day they joined the band or the lineup; a read row keeps its own', async () => {
    h.rows = [
      { chat_id: 'band', user_id: 'me', last_read_at: null },
      { chat_id: 'gig', user_id: 'me', last_read_at: null },
      { chat_id: 'mine', user_id: 'me', last_read_at: '2026-12-24T09:00:00Z' },
    ];
    const { error } = await getChats();
    expect(error).toBeNull();
    expect(h.counts).toEqual({ band: ['2026-12-01T10:00:00Z'], gig: ['2026-12-20T18:00:00Z'], mine: ['2026-12-24T09:00:00Z'] });
  });
});
