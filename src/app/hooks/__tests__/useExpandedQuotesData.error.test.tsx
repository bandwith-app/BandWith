import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

/**
 * Audit of #754 (12-22), M1: a quotes read that failed was silent. Home said 0 quotes, the
 * Quotes page "No quotes yet", and after a band switch the old band's quotes stayed.
 */
const getQuotes = vi.fn();
const getStats = vi.fn();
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
vi.mock('@/lib/services/quotes', () => ({
  getQuotes: (...a: unknown[]) => getQuotes(...a),
  getQuoteStats: (...a: unknown[]) => getStats(...a),
}));
vi.mock('@/lib/supabase', () => {
  const ch: any = { on: () => ch, subscribe: () => ch };
  return { supabase: { channel: () => ch, removeChannel: () => {} }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
vi.setConfig({ testTimeout: 60_000 });

import { useExpandedQuotesData } from '../useData';
import { homeQuoteStats } from '@/lib/quotePipeline';

const failed = { data: null, error: new Error('unreadable') };
const okStats = { data: { totalQuotes: 1, pendingQuotes: 1, acceptedQuotes: 0, totalPipeline: 900, acceptedRevenue: 0, pipeline: [], accepted: [] }, error: null };
const okQuotes = { data: [{ id: 'q-a', status: 'sent', total_amount: 900 }], error: null };

beforeEach(() => {
  getQuotes.mockReset();
  getStats.mockReset().mockResolvedValue(okStats);
});

describe('useExpandedQuotesData', () => {
  it('a failed read says so, with no quotes instead of an empty list: Home keeps the calendar’s holds', async () => {
    getQuotes.mockResolvedValue(failed);
    const { result } = renderHook(() => useExpandedQuotesData('b1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeTruthy();
    expect(result.current.quotes).toBeNull();
    const home = homeQuoteStats({ currency: 'USD', quotes: result.current.quotes, quoteEvents: [{ fee: 1500, currency: 'USD' }] });
    expect(home).toMatchObject({ totalQuotes: 1, totalPipeline: 1500 });
  });

  it('only the totals failed: the quotes that loaded are shown', async () => {
    getQuotes.mockResolvedValue(okQuotes);
    getStats.mockResolvedValue(failed);
    const { result } = renderHook(() => useExpandedQuotesData('b1'));
    await waitFor(() => expect(result.current.quotes).toHaveLength(1));
    expect(result.current.error).toBeNull();
  });

  it('a later failure keeps the quotes on screen, and a success clears the error', async () => {
    getQuotes.mockResolvedValueOnce(okQuotes);
    const { result } = renderHook(() => useExpandedQuotesData('b1'));
    await waitFor(() => expect(result.current.quotes).toHaveLength(1));
    getQuotes.mockResolvedValueOnce(failed);
    await act(async () => { await result.current.refetch(); });
    expect(result.current.error).toBeTruthy();
    expect(result.current.quotes).toHaveLength(1);
    getQuotes.mockResolvedValueOnce(okQuotes);
    await act(async () => { await result.current.refetch(); });
    expect(result.current.error).toBeNull();
  });

  it('read again on the way back: Home’s figures stay as they are until the answer', async () => {
    getQuotes.mockResolvedValue(okQuotes);
    const { result } = renderHook(() => useExpandedQuotesData('b1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const figures = () => homeQuoteStats({ currency: 'USD', quotes: result.current.quotes, quotesLoading: result.current.loading, stats: { totalPipeline: 5000, currency: 'USD' }, quoteEvents: [{ fee: 1500, currency: 'USD' }] } as Parameters<typeof homeQuoteStats>[0]);
    const before = figures();
    let answer: (v: unknown) => void = () => {};
    getQuotes.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    let read: Promise<unknown> = Promise.resolve();
    act(() => { read = result.current.refetch(); });
    expect(figures()).toEqual(before);
    await act(async () => { answer(okQuotes); await read; });
    expect(figures()).toEqual(before);
  });

  it('another band whose read fails never shows the first band’s quotes', async () => {
    getQuotes.mockResolvedValueOnce(okQuotes);
    const seen: { id: string; n: number | null }[] = [];
    const { result, rerender } = renderHook(({ id }) => {
      const r = useExpandedQuotesData(id);
      seen.push({ id, n: r.quotes?.length ?? null });
      return r;
    }, { initialProps: { id: 'bandA' } });
    await waitFor(() => expect(result.current.quotes).toHaveLength(1));
    getQuotes.mockResolvedValue(failed);
    rerender({ id: 'bandB' });
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(seen.filter((r) => r.id === 'bandB').every((r) => r.n === null)).toBe(true);
  });
});
