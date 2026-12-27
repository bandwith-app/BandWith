/** "Mark the month paid": what an admin had said a client paid of a night's deposit stays said (338 starts it again). */
import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as { event_id: string; private: Record<string, unknown> }[], fail: false, writes: [] as [unknown, Record<string, unknown>][] }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      update: (v: Record<string, unknown>) => ({
        in: async (_c: string, ids: string[]) => {
          db.writes.push([ids, v]);
          if (db.fail) return { error: { message: 'refused' } };
          // 338: the price is what was paid, and an earlier answer starts again.
          db.rows = db.rows.map((r) => ({ ...r, private: { ...r.private, ...v, paid_amount: v.payment_status === 'paid' ? r.private.fee : null, kept_amount: null } }));
          return { error: null };
        },
        eq: (_c: string, id: string) => ({ select: async () => (db.writes.push([id, v]), { data: [{ id }], error: null }) }),
      }),
    }),
  },
}));
vi.mock('../eventPrivate', async (orig) => ({ ...(await orig<typeof import('../eventPrivate')>()), getEventPrivate: vi.fn(async () => ({ data: db.rows, error: null })) }));

import { markNightsPaid } from '../residency';

const paid = { payment_status: 'paid', paid_on: '2026-12-26' };
beforeEach(() => {
  db.writes.length = 0;
  db.fail = false;
  db.rows = [
    { event_id: 'n1', private: { fee: 500, payment_status: 'partial', deposit_paid: true, deposit_amount: 800, kept_amount: 500 } },
    { event_id: 'n2', private: { fee: 500, payment_status: 'pending', kept_amount: null } },
  ];
});

it('the nights are paid, and the one with an answer keeps it', async () => {
  expect(await markNightsPaid(['n1', 'n2'], true, '2026-12-26')).toEqual({ error: null });
  expect(db.writes).toEqual([[['n1', 'n2'], paid], ['n1', { paid_amount: 500, kept_amount: 500 }]]);
});

it('refused, or marked not paid: nothing else is written', async () => {
  db.fail = true;
  expect((await markNightsPaid(['n1', 'n2'], true, '2026-12-26')).error).toBeTruthy();
  db.fail = false;
  await markNightsPaid(['n1'], false, '2026-12-26');
  expect(db.writes.map(([, v]) => v)).toEqual([paid, { payment_status: 'pending', paid_on: null }]);
});
