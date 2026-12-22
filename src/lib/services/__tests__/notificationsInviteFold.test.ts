/**
 * The inbox shows an invite sent twice once. A residency's invitation names its
 * first night: the question about that night alone (put back on another day) is
 * a row of its own (audit of #760, review round 2).
 */
import { describe, it, expect, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('@/lib/supabase', () => {
  const chain: unknown = new Proxy({}, {
    get: (_t, prop: string) => {
      if (prop !== 'then') return () => chain;
      const p = Promise.resolve({ data: db.rows.map((r) => ({ ...r })), error: null });
      return p.then.bind(p);
    },
  });
  return { supabase: { from: () => chain }, getSafeUser: async () => ({ data: { user: { id: 'u1' } } }) };
});

import { getNotifications } from '../notifications';

const invite = (id: string, data: Record<string, unknown>) => ({ id, type: 'event_invite', title: id, body: '', read: false, created_at: '2026-12-22T01:00:00Z', data });
const shown = async () => ((await getNotifications({ limit: 20 })).data ?? []).map((n) => [n.id, n.duplicate_ids ?? []]);

describe('invites folded in the inbox', () => {
  it('keeps the residency invitation next to the question about its first night', async () => {
    db.rows = [invite('night', { event_id: 'n1', back_on: true }), invite('residency', { residency: true, event_id: 'n1', event_ids: ['n1', 'n2'] })];
    expect(await shown()).toEqual([['night', []], ['residency', []]]);
  });

  it('still shows the same invite once', async () => {
    db.rows = [invite('b', { event_id: 'e1' }), invite('a', { event_id: 'e1' })];
    expect(await shown()).toEqual([['b', ['a']]]);
  });
});
