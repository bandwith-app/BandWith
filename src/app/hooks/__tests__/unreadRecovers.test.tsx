/** A list that couldn't be read says so, and clears by itself when the signal is back. */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const store = new Map<string, unknown>();
const net = { down: true };

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'me' } }) }));
vi.mock('@/lib/offline/storage', () => ({
  getCacheKey: (u: string, b: string | null, k: string) => `bw:${u}:${b || 'global'}:${k}`,
  getOfflineItem: async (k: string) => store.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown) => { store.set(k, v); },
  onCachedRolesChanged: () => () => {},
}));
vi.mock('@/lib/services/events', () => ({
  getEvents: async () => (net.down ? { data: null, error: new Error('Failed to fetch') } : { data: [], error: null }),
}));
vi.mock('@/lib/supabase', () => {
  const ch: any = { on: () => ch, subscribe: () => ch };
  return { supabase: { channel: () => ch, removeChannel: () => {} }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});

import { useExpandedEventsData } from '../useData';

describe('useExpandedEventsData', () => {
  it('is unread with no copy, and reads again when back online', async () => {
    const { result } = renderHook(() => useExpandedEventsData('b1', ['confirmed']));
    await waitFor(() => expect(result.current.unread).toBe(true));
    net.down = false;
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(result.current.unread).toBe(false));
    expect(result.current.error).toBeNull();
  });

  it('with a kept copy, a failed read is not "unread"', async () => {
    net.down = true;
    store.set('bw:me:b2:expanded_events_["confirmed"]', []);
    const { result } = renderHook(() => useExpandedEventsData('b2', ['confirmed']));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    await waitFor(() => expect(result.current.unread).toBe(false));
  });
});
