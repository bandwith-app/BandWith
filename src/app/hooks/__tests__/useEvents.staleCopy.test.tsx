import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

/**
 * Dec 20 feedback 87/303: the events read reports when the list on screen is
 * the device copy, and when that copy was saved.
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

describe('a musician with no band (audit Dec 22, M2)', () => {
  const NONE: string[] = [];
  const mine = { id: 'solo', band_id: null, title: 'Wedding, solo' };
  const FALLBACK = 'bw:me:global:events_fallback_{}';

  it('the last personal gig deleted: gone from the list and from the saved copy', async () => {
    store.set(FALLBACK, [mine]);
    getEvents.mockResolvedValue({ data: [], error: null });
    const { result } = renderHook(() => useEvents(NONE, undefined, true));
    await waitFor(() => expect(store.get(FALLBACK)).toEqual([]));
    await waitFor(() => expect(result.current.events).toEqual([]));
  });

  it('bands still loading: the saved gigs stay until the band list is known', async () => {
    store.set(FALLBACK, [mine]);
    getEvents.mockResolvedValue({ data: [], error: null });
    const { result, rerender } = renderHook(({ known }) => useEvents(NONE, undefined, known), { initialProps: { known: false } });
    await waitFor(() => expect(getEvents).toHaveBeenCalled());
    await waitFor(() => expect(result.current.events.map((e) => e.id)).toEqual(['solo']));
    expect(store.get(FALLBACK)).toEqual([mine]);
    rerender({ known: true });
    await waitFor(() => expect(result.current.events).toEqual([]));
  });

  it('a late "nothing" asked before the first band came never empties that band’s gigs', async () => {
    let late: (v: unknown) => void = () => {};
    getEvents.mockImplementation((ids: string[]) => (ids.length ? Promise.resolve({ data: [row], error: null }) : new Promise((r) => { late = r; })));
    const { result, rerender } = renderHook(({ bands }) => useEvents(bands, undefined, bands.length === 0), { initialProps: { bands: NONE } });
    await waitFor(() => expect(getEvents).toHaveBeenCalled());
    rerender({ bands: BANDS });
    await waitFor(() => expect(result.current.events.map((e) => e.id)).toEqual(['gig']));
    late({ data: [], error: null });
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current.events.map((e) => e.id)).toEqual(['gig']);
    expect(store.get(FALLBACK)).toEqual([row]);
  });
});

describe('no events: an answer, or not read yet', () => {
  const NONE: string[] = [];
  const FALLBACK = 'bw:me:global:events_fallback_{}';

  it('read and none: known, and still so with no signal, in this start and in the next', async () => {
    getEvents.mockResolvedValue({ data: [], error: null });
    const first = renderHook(() => useEvents(BANDS));
    expect(first.result.current.known).toBe(false);
    await waitFor(() => expect(first.result.current.known).toBe(true));
    online = false;
    await first.result.current.refetch();
    expect(first.result.current.known).toBe(true);
    first.unmount();
    const second = renderHook(() => useEvents(BANDS));
    await waitFor(() => expect(second.result.current.known).toBe(true));
    expect(second.result.current.events).toEqual([]);
  });

  it('no signal and no copy: not known, until the signal is back and they are read', async () => {
    online = false;
    getEvents.mockResolvedValue({ data: [], error: null });
    const { result } = renderHook(() => useEvents(BANDS));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.known).toBe(false);
    online = true;
    await result.current.refetch(true);
    await waitFor(() => expect(result.current.known).toBe(true));
  });

  it('the empty copy of before joining a band says nothing about that band', async () => {
    store.set(FALLBACK, []);
    let answer: (v: unknown) => void = () => {};
    getEvents.mockImplementation(() => new Promise((r) => { answer = r; }));
    const { result } = renderHook(() => useEvents(BANDS));
    await waitFor(() => expect(getEvents).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current.known).toBe(false);
    answer({ data: [], error: null });
    await waitFor(() => expect(result.current.known).toBe(true));
  });

  it('"nothing" asked before the bands are known is no answer; for a musician with no band it is', async () => {
    getEvents.mockResolvedValue({ data: [], error: null });
    const { result, rerender } = renderHook(({ none }) => useEvents(NONE, undefined, none), { initialProps: { none: false } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.known).toBe(false);
    expect(store.get(FALLBACK)).toBeUndefined();
    rerender({ none: true });
    await waitFor(() => expect(result.current.known).toBe(true));
  });
});

// Owner, Dec 23: deleted by somebody else, the event's chat stayed in my list.
it('an event deleted by somebody else says that its chat went; a changed one says nothing', async () => {
  const { onChatsGone } = await import('@/lib/chatsGone');
  const gone: unknown[] = [];
  const off = onChatsGone((g) => gone.push(g));
  getEvents.mockResolvedValue({ data: [row], error: null });
  const { result } = renderHook(() => useEvents(BANDS));
  await waitFor(() => expect(result.current.events).toHaveLength(1));
  await act(async () => { rt.change?.({ eventType: 'UPDATE', new: { id: 'gig' }, old: { id: 'gig' } }); });
  expect(gone).toEqual([]);
  await act(async () => { rt.change?.({ eventType: 'DELETE', old: { id: 'gig' } }); });
  expect(gone).toEqual([{ eventIds: ['gig'] }]);
  off();
});
