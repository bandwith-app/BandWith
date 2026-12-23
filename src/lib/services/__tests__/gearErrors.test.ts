/**
 * Dec 20 feedback 316: gear and kit errors are written for people, never
 * the server's own text ("new row violates row-level security policy").
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown } }));
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'in', 'order', 'single', 'maybeSingle']) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(db.result).then(resolve, reject);
  return {
    supabase: { from: () => chain, rpc: () => Promise.resolve({ data: [], error: null }) },
    isDemoMode: false,
  };
});

import { createInventoryItems, updateInventoryItem, listInventory, deleteInventoryItem } from '../inventory';
import { addKitToGig, createKit, listBandKits, loadGigKits } from '../gearKits';

const RLS = { message: 'new row violates row-level security policy for table "inventory"', code: '42501' };
const item = { name: 'PA speakers', category: 'Speakers', quantity: 2, status: 'available' };

beforeEach(() => {
  db.result = { data: null, error: RLS };
});

describe('gear services: no server text', () => {
  it('a refused save says "Not saved" and why', async () => {
    for (const res of [await createInventoryItems('b1', [{ id: 'i1', ...item }]), await updateInventoryItem('i1', item)]) {
      expect(res.error?.message).toBe('Not saved. Only band admins can do this.');
    }
  });

  it('reads, deletes and kit writes: no server text', async () => {
    const errors = [
      (await listInventory('b1')).error,
      (await deleteInventoryItem('i1')).error,
      (await listBandKits('b1')).error,
      (await loadGigKits('e1', 'b1')).error,
      (await createKit('b1', 'Club kit', '', [], 'k1')).error,
      (await addKitToGig('k1', 'e1')).error,
    ];
    for (const e of errors) {
      expect(e).toBeTruthy();
      expect(e!.message).not.toMatch(/row-level|violates/);
      expect(e!.message).toMatch(/Only band admins can do this\.$/);
    }
  });

  it('an unknown server error: the app’s words with Try again', async () => {
    db.result = { data: null, error: { message: 'duplicate key value violates unique constraint "x"', code: '23505' } };
    const { error } = await createKit('b1', 'Club kit', '', [], 'k1');
    expect(error?.message).toBe('Could not create the kit. Try again.');
  });
});
