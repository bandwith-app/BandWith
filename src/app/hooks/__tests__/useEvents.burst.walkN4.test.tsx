import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

/**
 * Walk N4: one full re-read for every changed row, and an older answer could land after
 * a newer one. A burst is read at once and then once more; the read asked last counts.
 */

const store = new Map<string, unknown>();
let cacheDelay = 0;
let online = true;
const roleListeners = new Set<() => void>();
const getEvents = vi.fn();
const rt = vi.hoisted(() => ({ change: undefined as undefined | ((c: unknown) => void) }));

// One user object, as the real AuthContext keeps it between renders.
const auth = { isAuthenticated: true, user: { id: 'me' } };
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({ getIsNetworkOnline: () => online }));
vi.mock('@/lib/offline/syncQueue', () => ({ getPendingMutations: async () => [] }));
vi.mock('@/lib/offline/storage', () => ({
  getCacheKey: (u: string, b: string | null, k: string) => `bw:${u}:${b || 'global'}:${k}`,
  // A slow device: the value is read now, the answer arrives `cacheDelay` ms later.
  getOfflineItem: async (k: string) => {
    const value = store.get(k) ?? null;
    if (cacheDelay) await new Promise((r) => setTimeout(r, cacheDelay));
    return value;
  },
  setOfflineItem: async (k: string, v: unknown) => { store.set(k, v); },
  onCachedRolesChanged: (cb: () => void) => {
    roleListeners.add(cb);
    return () => roleListeners.delete(cb);
  },
}));
vi.mock('@/lib/services/events', () => ({
  getEvents: (...args: unknown[]) => getEvents(...args),
  getEventStats: async () => ({ data: null, error: null }),
  getUpcomingEvents: async () => ({ data: [], error: null }),
  getMemberPersonalStats: async () => ({ data: null, error: null }),
}));
vi.mock('@/lib/supabase', () => {
  const ch: any = { on: (_: string, _f: unknown, cb: (c: unknown) => void) => { rt.change = cb; return ch; }, subscribe: () => ch };
  return { supabase: { channel: () => ch, removeChannel: () => {} }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});

import { useEvents } from '../useData';

const row = { id: 'gig', band_id: 'b1', title: 'Rooftop Session' };
const BANDS = ['b1'];

beforeEach(() => {
  store.clear();
  roleListeners.clear();
  cacheDelay = 0;
  online = true;
  getEvents.mockReset();
});

const change = () => rt.change?.({ eventType: 'UPDATE', new: { id: 'gig' }, old: { id: 'gig' } });
afterEach(() => vi.useRealTimers());

const open = async () => {
  getEvents.mockResolvedValue({ data: [row], error: null });
  const view = renderHook(() => useEvents(BANDS));
  await waitFor(() => expect(view.result.current.events).toHaveLength(1));
  vi.useFakeTimers();
  getEvents.mockClear();
  return view;
};
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('the calendar and its live changes', () => {
  it('one change is read at once: my own shows with no wait', async () => {
    const { result } = await open();
    getEvents.mockResolvedValue({ data: [{ ...row, title: 'Moved' }], error: null });
    act(change);
    await pass(0);
    expect(result.current.events[0].title).toBe('Moved');
    await pass(2000);
    expect(getEvents).toHaveBeenCalledTimes(1);
  });

  it('a series saved row by row: one read at once and one for the rest', async () => {
    await open();
    for (let i = 0; i < 20; i++) {
      act(change);
      await pass(50);
    }
    await pass(2000);
    expect(getEvents).toHaveBeenCalledTimes(2);
  });

  it('an older answer that lands last is dropped, and says what the newer read said', async () => {
    const { result } = await open();
    let late: (v: unknown) => void = () => {};
    getEvents.mockImplementationOnce(() => new Promise((r) => { late = r; }));
    getEvents.mockResolvedValue({ data: [{ ...row, title: 'New' }], error: null });
    let first: Promise<boolean>;
    act(() => { first = result.current.refetch(true); });
    await pass(0);
    await act(async () => { await result.current.refetch(true); });
    await act(async () => { late({ data: [{ ...row, title: 'Old' }], error: null }); await first; });
    expect(result.current.events[0].title).toBe('New');
    expect(store.get('bw:me:b1:events_{}')).toEqual([{ ...row, title: 'New' }]);
    expect(await first!).toBe(true);
  });

  it('gone from the screen: nothing is read afterwards', async () => {
    const { unmount } = await open();
    act(change);
    await pass(0);
    act(change);
    unmount();
    await pass(2000);
    expect(getEvents).toHaveBeenCalledTimes(1);
  });
});
