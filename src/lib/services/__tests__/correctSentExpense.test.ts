/**
 * Offline, Dec 24: an expense added with no signal, sent with its answer lost, then corrected here. Another
 * admin had corrected it too: theirs is never covered without asking.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const conds: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let insert: Row | null = null;
    const run = () => {
      if (table === 'events') return [{ id: 'g1', currency: 'USD' }];
      const hit = db.rows.filter((r) => conds.every((c) => c(r)));
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      return hit.map((r) => ({ ...r }));
    };
    const b: any = {
      insert: (r: Row) => ((insert = r), b),
      update: (p: Row) => ((patch = p), b),
      select: () => b,
      in: () => b,
      single: async () => ({ data: run()[0] ?? null, error: null }),
      eq: (k: string, v: unknown) => (conds.push((r) => r[k] === v), b),
      is: (k: string, v: unknown) => (conds.push((r) => (r[k] ?? null) === v), b),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: any, no: any) => {
        if (insert) {
          if (db.rows.some((r) => r.id === insert!.id)) return Promise.resolve({ error: { code: '23505', message: 'duplicate' } }).then(ok, no);
          db.rows.push({ ...insert });
          return Promise.resolve({ error: null }).then(ok, no);
        }
        return Promise.resolve({ data: run(), error: null }).then(ok, no);
      },
    };
    return b;
  };
  return { isDemoMode: false, supabase: { from, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
import { CHANGED_SINCE, replayKeptAction } from '@/lib/offline/keptActionReplay';

const base = { id: 'x1', band_id: 'b1', event_id: 'g1', date: '2026-12-31', type: 'expense', category: 'PARKING', title: 'Parking', amount: 40 };
const send = (row: Row, mine: Row[] = [base], more: Row = {}) => replayKeptAction('add_expense', { eventId: 'g1', row: { ...base, ...row }, words: '', edited: true, mine, ...more });

beforeEach(() => {
  db.rows = [{ ...base }];
});

describe('an expense corrected here after its first send got there', () => {
  it('nobody else touched it: mine is written', async () => {
    expect(await send({ amount: 45 })).toEqual({ ok: true });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ amount: 45, title: 'Parking' });
  });
  it('another admin corrected the amount too: nothing is written, it is asked, with what it is now', async () => {
    db.rows[0].amount = 60;
    expect(await send({ amount: 45 })).toMatchObject({ ok: false, refused: true, error: { code: CHANGED_SINCE, theirs: { words: 'Parking: $60', row: { amount: 60 } } } });
    expect(db.rows[0].amount).toBe(60);
  });
  it('they fixed the title, I fixed the amount: both stay', async () => {
    db.rows[0].title = 'Parking, two vans';
    expect(await send({ amount: 45 })).toEqual({ ok: true });
    expect(db.rows[0]).toMatchObject({ amount: 45, title: 'Parking, two vans' });
  });
  it('corrected twice here, only the first version got there: all of mine is written', async () => {
    expect(await send({ title: 'Garage', amount: 45 }, [base, { ...base, title: 'Garage' }])).toEqual({ ok: true });
    expect(db.rows[0]).toMatchObject({ title: 'Garage', amount: 45 });
  });
  it('"Use mine": over theirs, only where I corrected it; what I never touched stays theirs', async () => {
    const theirs = { ...base, title: 'Garage B', amount: 60, category: 'TRAVEL' };
    db.rows = [{ ...theirs }];
    expect(await send({ title: 'Garage A' })).toMatchObject({ refused: true });
    expect(await send({ title: 'Garage A' }, [base], { seen: theirs })).toEqual({ ok: true });
    expect(db.rows[0]).toMatchObject({ title: 'Garage A', amount: 60, category: 'TRAVEL' });
  });
  it('"Use mine" tapped later, corrected again since: asked again, never over the newer one', async () => {
    db.rows[0].amount = 52;
    expect(await send({ amount: 45 }, [base], { seen: { ...base, amount: 60 } })).toMatchObject({ refused: true, error: { theirs: { words: 'Parking: $52' } } });
    expect(db.rows[0].amount).toBe(52);
  });
  it('"Use mine" on one deleted since: refused, never made again', async () => {
    db.rows = [];
    expect(await send({ amount: 45 }, [base], { seen: { ...base, amount: 60 } })).toMatchObject({ ok: false, error: { code: '42501' } });
    expect(db.rows).toHaveLength(0);
  });
  it('only its kind or its day was corrected by both: the words say what it is now', async () => {
    db.rows[0].category = 'RENTAL';
    expect(await send({ category: 'FOOD' })).toMatchObject({ error: { theirs: { words: 'Parking: $40 · Rental' } } });
    db.rows[0] = { ...base, date: '2026-12-29' };
    expect(await send({ date: '2026-12-30' })).toMatchObject({ error: { theirs: { words: 'Parking: $40 · Tue, Dec 29' } } });
  });
  it('mileage turned into an amount here: the distance goes; turned by them, it is asked', async () => {
    const miles = { ...base, amount: 7.25, distance: 10, distance_unit: 'mi', distance_rate: 0.725, description: '10 mi × 0.725' };
    db.rows = [{ ...miles }];
    expect(await send({ amount: 45 }, [miles])).toEqual({ ok: true });
    expect(db.rows[0]).toMatchObject({ amount: 45, distance: null });
    db.rows = [{ ...miles, amount: 14.5, distance: 20 }];
    expect(await send({ amount: 45 }, [miles])).toMatchObject({ ok: false, refused: true });
    expect(db.rows[0]).toMatchObject({ amount: 14.5, distance: 20 });
  });
});
