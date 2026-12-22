import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

/**
 * Dec 20 feedback 87/303: the events read reports when the list on screen is
 * the device copy, and when that copy was saved.
 */

const store = new Map<string, unknown>();
let cacheDelay = 0;
const roleListeners = new Set<() => void>();
const getEvents = vi.fn();

// One user object, as the real AuthContext keeps it between renders.
const auth = { isAuthenticated: true, user: { id: 'me' } };
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({ getIsNetworkOnline: () => true }));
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
  const ch: any = { on: () => ch, subscribe: () => ch };
  return { supabase: { channel: () => ch, removeChannel: () => {} }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});

import { useEvents } from '../useData';

const row = { id: 'gig', band_id: 'b1', title: 'Rooftop Session' };
const BANDS = ['b1'];

beforeEach(() => {
  store.clear();
  roleListeners.clear();
  cacheDelay = 0;
  getEvents.mockReset();
});

describe('useEvents after a failed read', () => {
  it('a read that worked stamps the copy; a later failed read says how old it is', async () => {
    getEvents.mockResolvedValueOnce({ data: [row], error: null });
    const first = renderHook(() => useEvents(BANDS));
    await waitFor(() => expect(first.result.current.events).toHaveLength(1));
    expect(first.result.current.error).toBeNull();
    expect(first.result.current.staleSince).toBeNull();
    const stamp = store.get('bw:me:b1:events_{}:at') as number;
    expect(typeof stamp).toBe('number');
    first.unmount();

    getEvents.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    const second = renderHook(() => useEvents(BANDS));
    await waitFor(() => expect(second.result.current.error).toBeTruthy());
    await waitFor(() => expect(second.result.current.events).toHaveLength(1));
    expect(second.result.current.staleSince).toBe(stamp);
  });

  it('no copy on the device: the error with no events and no date', async () => {
    getEvents.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    const { result } = renderHook(() => useEvents(BANDS));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.events).toHaveLength(0);
    expect(result.current.staleSince).toBeNull();
  });
});
