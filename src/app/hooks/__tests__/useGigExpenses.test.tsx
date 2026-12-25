/**
 * Block 7 review L9: a delete refused because the expense was already deleted
 * (by another admin) kept the row on the gig's list. The list is read again.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const db = vi.hoisted(() => ({ rows: [] as { id: string; title: string; amount: number; date: string }[] }));
vi.mock('@/lib/services/transactions', () => ({
  getGigExpenses: vi.fn(async () => ({ data: [...db.rows], error: null })),
  deleteTransaction: vi.fn(async () => ({
    error: Object.assign(new Error('Not deleted: only band admins can delete this, or it was already deleted.'), { refused: true }),
  })),
}));

import { deleteTransaction } from '@/lib/services/transactions';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { enqueueMutation, getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';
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

describe('a waiting expense deleted', () => {
  const add = (sent?: true) => enqueueMutation('add_expense', { eventId: 'gig-1', row: { id: 'x1', title: 'Parking', amount: 40 }, words: 'Parking', ...(sent ? { sent } : {}) }, undefined, { owner: 'u-1' });
  const open = async () => {
    const { result } = renderHook(() => useGigExpenses('gig-1', true));
    await waitFor(() => expect(result.current.expenses.map((e) => e.id)).toEqual(['x1']));
    return result;
  };
  beforeEach(() => {
    localStorage.clear();
    setOfflineQueueUser('u-1');
    db.rows = [];
    vi.mocked(deleteTransaction).mockClear();
  });
  afterEach(() => reportNetworkStatus(true));
  it('never sent: only here', async () => {
    await add();
    const result = await open();
    await act(async () => void expect(await result.current.remove('x1')).toBe(true));
    expect(deleteTransaction).not.toHaveBeenCalled();
    expect(await getPendingMutations()).toEqual([]);
  });
  it('sent once with no answer: it may be on the server, so it is deleted there too', async () => {
    await add(true);
    const result = await open();
    await act(async () => void expect(await result.current.remove('x1')).toBe(true));
    expect(deleteTransaction).toHaveBeenCalledWith('x1');
    expect(await getPendingMutations()).toEqual([]);
  });
  it('the same with no signal: said, and it stays', async () => {
    await add(true);
    const result = await open();
    reportNetworkStatus(false);
    await act(async () => void expect(await result.current.remove('x1')).toBe(false));
    expect(result.current.deleteError?.id).toBe('x1');
    expect(await getPendingMutations()).toHaveLength(1);
  });
});
