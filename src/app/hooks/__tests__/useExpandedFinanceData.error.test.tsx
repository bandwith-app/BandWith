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
import { MONEY_FLOW_CHANGED } from '@/lib/moneyFlow';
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

  it('other numbers than the last read: Analytics, open under Money flow, is told; the same ones: it is not', async () => {
    const told = vi.fn();
    window.addEventListener(MONEY_FLOW_CHANGED, told);
    try {
      getStats.mockResolvedValue(okStats);
      getTx.mockResolvedValue(okTx);
      const { result } = renderHook(() => useExpandedFinanceData('b1'));
      await waitFor(() => expect(result.current.data.flow?.in).toBe(900));
      told.mockClear();
      await act(async () => { await result.current.refetch(); });
      expect(told).not.toHaveBeenCalled();
      getStats.mockResolvedValue({ data: moneyFlowOf(1400, 100), error: null });
      await act(async () => { await result.current.refetch(); });
      expect(told).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(MONEY_FLOW_CHANGED, told);
    }
  });

  it('two reads at once (a payout sent and undone): the one asked last stays, whoever answers last', async () => {
    getStats.mockResolvedValueOnce(okStats);
    getTx.mockResolvedValue(okTx);
    const { result } = renderHook(() => useExpandedFinanceData('b1'));
    await waitFor(() => expect(result.current.data.flow?.out).toBe(100));
    let late: (v: unknown) => void = () => {};
    getStats.mockReturnValueOnce(new Promise((r) => { late = r; })).mockResolvedValueOnce(okStats);
    await act(async () => {
      const sent = result.current.refetch();
      await result.current.refetch();
      late({ data: moneyFlowOf(900, 350), error: null });
      await sent;
    });
    expect(result.current.data.flow?.out).toBe(100);
    expect(result.current.loading).toBe(false);
  });

  it('an entry counted once is listed with its reason, even when ten newer ones come after it', async () => {
    const year = new Date().getFullYear();
    const tx = (id: string, date: string) => ({ id, band_id: 'b1', title: id, amount: 250, type: 'expense', category: 'OTHER', date });
    const recent = Array.from({ length: 10 }, (_, i) => tx(`new-${i}`, `${year}-09-${10 + i}`));
    getStats.mockResolvedValue({ data: moneyFlowOf(900, 100, { once: { twice: { gig: 'Wedding', musician: 'Marta C.', date: `${year}-02-01` } } }), error: null });
    getTx.mockImplementation(async (_b: string, o: { limit?: number }) => ({ data: o.limit ? recent : [...recent, tx('old', `${year}-03-01`), tx('twice', `${year}-02-02`)], error: null }));
    const { result } = renderHook(() => useExpandedFinanceData('b1'));
    await waitFor(() => expect(result.current.data.recentTransactions).toHaveLength(11));
    expect(result.current.data.recentTransactions[10].id).toBe('twice');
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
