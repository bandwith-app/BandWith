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

import { updateGigExpense, updateTransaction, type GigExpense } from '../transactions';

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

/** Second review of train 4: the gig's own expense sheet wrote the whole row over what Money had saved meanwhile. */
describe('updateGigExpense over the expense as it was opened', () => {
  const opened: GigExpense = { id: 't1', title: 'PA rental', amount: 100, category: 'RENTAL', date: '2026-11-12', distance: null, distance_unit: null, distance_rate: null };
  const row = (over: Row = {}) => ({ band_id: 'b1', event_id: 'e1', type: 'expense', title: 'PA rental', amount: 100, category: 'RENTAL', date: '2026-11-12', ...over });
  beforeEach(() => { db.rows = [{ ...opened, type: 'expense', description: 'Invoice 12' }]; });

  it('a title fixed here leaves the amount changed in Money', async () => {
    db.rows[0].amount = 80;
    expect((await updateGigExpense(opened, row({ title: 'PA and lights' }))).error).toBeNull();
    expect(db.rows[0]).toMatchObject({ title: 'PA and lights', amount: 80, description: 'Invoice 12' });
  });

  it('the amount changed on both sides: nothing written, theirs comes back; over theirs it is saved', async () => {
    db.rows[0].amount = 80;
    const res = await updateGigExpense(opened, row({ amount: 120 }));
    expect(res.changed).toMatchObject({ amount: 80 });
    expect(db.rows[0].amount).toBe(80);
    await updateGigExpense({ ...opened, amount: 80 }, row({ amount: 120 }));
    expect(db.rows[0]).toMatchObject({ amount: 120, description: 'Invoice 12' });
  });

  it('a mileage made an amount loses its distance; one whose distance changed there is asked', async () => {
    const drive: GigExpense = { ...opened, title: 'Drive', amount: 50, category: 'TRAVEL', distance: 100, distance_unit: 'km', distance_rate: 0.5, description: '100 km × 0.5' };
    db.rows = [{ ...drive, type: 'expense' }];
    await updateGigExpense(drive, row({ title: 'Drive', category: 'TRAVEL', amount: 45 }));
    expect(db.rows[0]).toMatchObject({ amount: 45, distance: null, distance_unit: null, distance_rate: null, description: null });
    db.rows = [{ ...drive, type: 'expense', distance: 90, amount: 45 }];
    expect((await updateGigExpense(drive, row({ title: 'Drive', category: 'TRAVEL', amount: 60, distance: 120, distance_unit: 'km', distance_rate: 0.5, description: '120 km × 0.5' }))).changed).toMatchObject({ distance: 90 });
  });

  it('typed back after a save whose answer was lost: that save does not stay', async () => {
    db.rows[0].amount = 120;
    await updateGigExpense(opened, row(), { amount: 120 });
    expect(db.rows[0].amount).toBe(100);
  });

  it('refused by the server: no row, no "someone else"', async () => {
    db.refuse = true;
    expect(await updateGigExpense(opened, row({ title: 'PA and lights' }))).toMatchObject({ data: null, error: null });
  });
});
