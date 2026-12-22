/**
 * Audit of #764 (C2): an edit of a ledger row is written only while the row still has the values it was made over.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], refuse: false }));
vi.mock('@/lib/supabase', () => {
  const from = () => {
    const conds: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    const run = () => {
      const hit = db.rows.filter((r) => conds.every((c) => c(r)));
      if (patch && db.refuse) return [];
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      return hit.map((r) => ({ ...r }));
    };
    const b: any = {
      update: (p: Row) => ((patch = p), b),
      select: () => b,
      eq: (k: string, v: unknown) => (conds.push((r) => r[k] === v), b),
      is: (k: string, v: unknown) => (conds.push((r) => (r[k] ?? null) === v), b),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: any, no: any) => Promise.resolve({ data: run(), error: null }).then(ok, no),
    };
    return b;
  };
  return { supabase: { from }, getSafeUser: vi.fn() };
});

import { updateTransaction } from '../transactions';

beforeEach(() => {
  db.refuse = false;
  db.rows = [{ id: 't1', title: 'PA rental', amount: 100, type: 'expense', category: null, date: '2026-11-12' }];
});

describe('updateTransaction over the opened values', () => {
  it('still the same: written', async () => {
    const res = await updateTransaction('t1', { amount: 110 }, { amount: 100, type: 'expense' });
    expect(res.data).toMatchObject({ amount: 110 });
    expect(res.changed).toBeUndefined();
  });

  it('changed since: nothing written, and the row as it is now comes back', async () => {
    db.rows[0].amount = 120;
    const res = await updateTransaction('t1', { amount: 110 }, { amount: 100, type: 'expense' });
    expect(res).toMatchObject({ data: null, error: null, changed: { amount: 120 } });
    expect(db.rows[0].amount).toBe(120);
  });

  it('another field changed since: both changes stay', async () => {
    db.rows[0].amount = 120;
    await updateTransaction('t1', { title: 'PA and lights' }, { title: 'PA rental' });
    expect(db.rows[0]).toMatchObject({ title: 'PA and lights', amount: 120 });
  });

  it('an empty value is matched as empty', async () => {
    const res = await updateTransaction('t1', { category: 'RENT' }, { category: undefined });
    expect(res.data).toMatchObject({ category: 'RENT' });
  });

  it('a first try whose answer was lost: it is in, not "changed"', async () => {
    db.rows[0].amount = 110;
    const res = await updateTransaction('t1', { amount: 110 }, { amount: 100, type: 'expense' });
    expect(res.data).toMatchObject({ amount: 110 });
    expect(res.changed).toBeUndefined();
  });

  it('refused, or gone: no row and no "changed"', async () => {
    db.refuse = true;
    expect(await updateTransaction('t1', { amount: 110 }, { amount: 100 })).toEqual({ data: null, error: null });
    db.rows = [];
    expect(await updateTransaction('t1', { amount: 110 }, { amount: 100 })).toEqual({ data: null, error: null });
  });

  it('a first try with no answer had been written, and the amount was typed again: not someone else\'s change', async () => {
    db.rows[0].amount = 110;
    const res = await updateTransaction('t1', { amount: 115 }, { amount: 100, type: 'expense' }, { amount: 110 });
    expect(res.data).toMatchObject({ amount: 115 });
    db.rows[0].amount = 120;
    expect((await updateTransaction('t1', { amount: 116 }, { amount: 100, type: 'expense' }, { amount: 110 })).changed).toMatchObject({ amount: 120 });
  });
});
