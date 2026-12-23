import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

/**
 * Block 7: a failed totals read must reach the Money flow screen. The hook
 * kept the old totals and never said the read failed (stale money, no sign).
 */
const getStats = vi.fn();
const getTx = vi.fn();
const auth = { isAuthenticated: true, user: { id: 'me' } };
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({ getIsNetworkOnline: () => true }));
vi.mock('@/lib/offline/syncQueue', () => ({ getPendingMutations: async () => [] }));
vi.mock('@/lib/offline/storage', () => ({
  getCacheKey: (u: string, b: string | null, k: string) => `bw:${u}:${b || 'global'}:${k}`,
  getOfflineItem: async () => null,
  setOfflineItem: async () => {},
  onCachedRolesChanged: () => () => {},
}));
vi.mock('@/lib/services/transactions', () => ({
  getTransactions: (...a: unknown[]) => getTx(...a),
}));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyFlow: (...a: unknown[]) => getStats(...a) }));
vi.mock('@/lib/supabase', () => {
  const ch: any = { on: () => ch, subscribe: () => ch };
  return { supabase: { channel: () => ch, removeChannel: () => {} }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});

vi.setConfig({ testTimeout: 60_000 });

import { useExpandedFinanceData } from '../useData';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { moneyFlowOf } from '@/test/moneyFlowOf';

const okStats = { data: moneyFlowOf(900, 100), error: null };
const okTx = { data: [], error: null };

beforeEach(() => {
  getStats.mockReset();
  getTx.mockReset();
});

describe('useExpandedFinanceData error', () => {
  it('a failed stats read sets error, keeps the old totals, and a later success clears it', async () => {
    getStats.mockResolvedValueOnce(okStats);
    getTx.mockResolvedValue(okTx);
    const { result } = renderHook(() => useExpandedFinanceData('b1'));
    await waitFor(() => expect(result.current.data.flow?.left).toBe(800));
    expect(result.current.error).toBeNull();

    getStats.mockResolvedValueOnce({ data: null, error: new Error('currency unreadable') });
    await act(async () => { await result.current.refetch(); });
    expect(result.current.error).toBeTruthy();
    expect(result.current.data.flow?.left).toBe(800);

    getStats.mockResolvedValueOnce(okStats);
    await act(async () => { await result.current.refetch(); });
    expect(result.current.error).toBeNull();
  });

  it('a failed transactions read sets error too', async () => {
    getStats.mockResolvedValue(okStats);
    getTx.mockResolvedValueOnce({ data: null, error: new Error('rls') });
    const { result } = renderHook(() => useExpandedFinanceData('b1'));
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });

  it('a payout sent or undone on another screen is read again at once', async () => {
    getStats.mockResolvedValueOnce(okStats);
    getTx.mockResolvedValue(okTx);
    const { result } = renderHook(() => useExpandedFinanceData('b1'));
    await waitFor(() => expect(result.current.data.flow?.out).toBe(100));
    getStats.mockResolvedValueOnce({ data: moneyFlowOf(900, 350), error: null });
    act(() => void window.dispatchEvent(new Event(PAYOUTS_CHANGED)));
    await waitFor(() => expect(result.current.data.flow?.out).toBe(350));
  });

  it('switching band: the old band totals are never shown as the new band, and its error stands alone (M4)', async () => {
    getStats.mockResolvedValueOnce(okStats);
    getTx.mockResolvedValue(okTx);
    const { result, rerender } = renderHook(({ id }) => useExpandedFinanceData(id), { initialProps: { id: 'bandA' } });
    await waitFor(() => expect(result.current.data.flow?.left).toBe(800));
    expect(result.current.savedAt).toBeGreaterThan(0);

    getStats.mockResolvedValue({ data: null, error: new Error('band B unreadable') });
    rerender({ id: 'bandB' });
    // Not even for one render does B show A's totals.
    expect(result.current.data.flow).toBeNull();
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.data.flow).toBeNull();
    expect(result.current.savedAt).toBeNull();
  });

  it('switching band: the very first render is loading, without the old band error (L2)', async () => {
    getStats.mockResolvedValue({ data: null, error: new Error('band A unreadable') });
    getTx.mockResolvedValue(okTx);
    const renders: { id: string; loading: boolean; error: Error | null }[] = [];
    const { result, rerender } = renderHook(
      ({ id }) => {
        const r = useExpandedFinanceData(id);
        renders.push({ id, loading: r.loading, error: r.error });
        return r;
      },
      { initialProps: { id: 'bandA' } },
    );
    await waitFor(() => expect(result.current.error).toBeTruthy());
    await waitFor(() => expect(result.current.loading).toBe(false));

    getStats.mockResolvedValue(okStats);
    rerender({ id: 'bandB' });
    expect(renders.find((r) => r.id === 'bandB')).toEqual({ id: 'bandB', loading: true, error: null });
    await waitFor(() => expect(result.current.loading).toBe(false));
  });
});
