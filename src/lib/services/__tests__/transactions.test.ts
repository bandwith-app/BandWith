/**
 * Block 7 review (12-21):
 * - L4: a CHECK violation on the distance columns (transactions_distance_shape)
 *   was read as "a database before 204" and the update ran again without the
 *   distance: the constraint error is now returned, and only 42703 / PGRST204
 *   retry without the columns.
 * - L9: a delete refused by RLS deletes no row and returns no error; it read
 *   as success. The deleted rows are checked now.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  updates: [] as Record<string, unknown>[],
  updateErrors: [] as Array<null | { code?: string; message: string }>,
  deleteResult: { data: [{ id: 't1' }] as unknown[] | null, error: null as null | { code?: string; message: string } },
  deleteSelected: false,
}));

vi.mock('../../supabase', () => ({
  getSafeUser: async () => ({ data: { user: { id: 'u1' } } }),
  supabase: {
    from: () => ({
      update: (row: Record<string, unknown>) => {
        db.updates.push(row);
        const error = db.updateErrors.length ? db.updateErrors.shift() ?? null : null;
        const answer = { data: error ? null : [row], error };
        const q: any = { eq: () => q, is: () => q, select: async () => answer };
        return q;
      },
      delete: () => ({
        eq: () => {
          const answer = { data: null, error: db.deleteResult.error };
          return {
            select: async () => {
              db.deleteSelected = true;
              return db.deleteResult;
            },
            then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(answer).then(ok, ko),
          };
        },
      }),
    }),
  },
}));

import { deleteTransaction, updateGigExpense } from '../transactions';
import { serverErrorText } from '@/lib/deletionRefusal';

const opened = { id: 't1', title: 'Drive', amount: 50, category: 'TRAVEL', date: '2026-11-10', distance: 100, distance_unit: 'km' as const, distance_rate: 0.5 };
const mileage = { band_id: 'b1', event_id: 'e1', type: 'expense', category: 'TRAVEL', title: 'Mileage', amount: 60, distance: 120, distance_unit: 'km', distance_rate: 0.5 };

beforeEach(() => {
  db.updates = [];
  db.updateErrors = [];
  db.deleteResult = { data: [{ id: 't1' }], error: null };
  db.deleteSelected = false;
});

describe('updateGigExpense: only a missing column means an older database (L4)', () => {
  it('a CHECK violation on the distance is returned, never retried without the distance', async () => {
    db.updateErrors = [{ code: '23514', message: 'new row for relation "transactions" violates check constraint "transactions_distance_shape"' }];
    const { error } = await updateGigExpense(opened, mileage);
    expect(db.updates).toHaveLength(1);
    expect(error?.message).toMatch(/transactions_distance_shape/);
  });

  it('a database before 204 (42703 / PGRST204) is retried without the distance columns', async () => {
    db.updateErrors = [{ code: 'PGRST204', message: "Could not find the 'distance' column of 'transactions' in the schema cache" }];
    const { error } = await updateGigExpense(opened, mileage);
    expect(error).toBeNull();
    expect(db.updates).toHaveLength(2);
    expect(db.updates[1]).not.toHaveProperty('distance');
    expect(db.updates[1]).toMatchObject({ amount: 60, title: 'Mileage' });
  });
});

describe('deleteTransaction: a refused delete is reported (L9)', () => {
  it('no row deleted (RLS): an error, not a success', async () => {
    db.deleteResult = { data: [], error: null };
    const { error } = await deleteTransaction('t1');
    expect(error).toBeTruthy();
    expect(error?.message).toBe('Not deleted: only band admins can delete this, or it was already deleted.');
    // Written for people: screens show it as it is, not as "Only band admins can do this".
    expect(serverErrorText(error, 'Could not delete the transaction')).toBe(error?.message);
  });

  it('the row deleted: no error', async () => {
    const { error } = await deleteTransaction('t1');
    expect(error).toBeNull();
    expect(db.deleteSelected).toBe(true);
  });
});
