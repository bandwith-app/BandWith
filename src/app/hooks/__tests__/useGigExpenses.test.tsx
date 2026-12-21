/**
 * Block 7 review L9: a delete refused because the expense was already deleted
 * (by another admin) kept the row on the gig's list. The list is read again.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const db = vi.hoisted(() => ({ rows: [] as { id: string; title: string; amount: number; date: string }[] }));
vi.mock('@/lib/services/transactions', () => ({
  getGigExpenses: vi.fn(async () => ({ data: [...db.rows], error: null })),
  deleteTransaction: vi.fn(async () => ({
    error: Object.assign(new Error('Not deleted: only band admins can delete this, or it was already deleted.'), { refused: true }),
  })),
}));

import { useGigExpenses } from '../useGigExpenses';

describe('useGigExpenses (review L9)', () => {
  it('a refused delete reloads the list: a row already gone leaves it', async () => {
    db.rows = [
      { id: 'van', title: 'Van rental', amount: 180, date: '2026-11-14' },
      { id: 'parking', title: 'Parking', amount: 25, date: '2026-11-14' },
    ];
    const { result } = renderHook(() => useGigExpenses('gig-1', true));
    await waitFor(() => expect(result.current.expenses).toHaveLength(2));
    // Another admin deleted the van meanwhile.
    db.rows = [{ id: 'parking', title: 'Parking', amount: 25, date: '2026-11-14' }];
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.remove('van');
    });
    expect(ok).toBe(false);
    expect(result.current.deleteError?.message).toContain('already deleted');
    await waitFor(() => expect(result.current.expenses.map((e) => e.id)).toEqual(['parking']));
  });
});
