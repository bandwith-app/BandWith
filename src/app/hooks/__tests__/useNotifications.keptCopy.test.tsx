// @vitest-environment jsdom
/** Offline study, Dec 24: opened with no signal, the bell said "No notifications yet" and its number went to 0. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { keptStore } from '@/lib/offline/__tests__/keptStore';

const h = vi.hoisted(() => ({ online: true, rows: [] as unknown[], unread: 3, me: 'me', update: (_n: unknown): void => {} }));
const NO_SIGNAL = { message: 'TypeError: Failed to fetch', code: '' };
vi.mock('@/lib/offline/storage', async () => (await import('@/lib/offline/__tests__/keptStore')).storageMock());
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: h.me } }) }));
vi.mock('@/lib/safetyNetPoll', () => ({ startSafetyNetPoll: () => () => {} }));
vi.mock('@/lib/services/notifications', () => ({
  getNotifications: async () => (h.online ? { data: h.rows, error: null } : { data: null, error: NO_SIGNAL }),
  getUnreadCount: async () => (h.online ? { data: h.unread, error: null } : { data: null, error: NO_SIGNAL }),
  subscribeToNotifications: (_insert: unknown, update: (n: unknown) => void) => { h.update = update; return () => {}; },
  isChatNotificationType: () => false,
}));
import { useNotifications, useUnreadCount } from '../useData';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
beforeEach(() => {
  keptStore.clear();
  setDeviceAccount('me');
  h.online = true;
  h.me = 'me';
  h.rows = [{ id: 'n1', type: 'event_update', title: 'Load-in moved to 5 PM', read: false, data: {} }];
});
afterEach(() => { cleanup(); __resetDeviceAccount(); });

describe('the notifications with no signal', () => {
  it('the ones seen last, with when they are from; never taken as a fresh read', async () => {
    const first = renderHook(() => useNotifications({ excludeChat: true }));
    await settle();
    expect(first.result.current.savedAt).toBeNull();
    first.unmount();
    h.online = false;
    const { result } = renderHook(() => useNotifications({ excludeChat: true }));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    expect(result.current.savedAt).toBeGreaterThan(0);
    expect(result.current.error).toBeNull();
    expect(result.current.readAt()).toBe(0);
    h.online = true;
    h.rows = [];
    await act(async () => { await result.current.refetch(); });
    expect(result.current.notifications).toEqual([]);
    expect(result.current.savedAt).toBeNull();
  });

  it('one read since: read also when opened with no signal; never in the copy of who signs in next', async () => {
    const copies = () => Object.fromEntries([...keptStore].map(([k, v]) => [k.split(':')[1], (v as { v: { read: boolean }[] }).v.map((n) => n.read)]));
    const { rerender } = renderHook(() => useNotifications({ excludeChat: true }));
    await settle();
    act(() => h.update({ ...(h.rows[0] as object), read: true }));
    await settle();
    expect(copies()).toEqual({ me: [true] });
    keptStore.set([...keptStore.keys()][0].replace('bw:me:', 'bw:other:'), { v: [], at: 1 });
    h.me = 'other';
    setDeviceAccount('other');
    rerender();
    act(() => h.update({ ...(h.rows[0] as object), read: false }));
    await settle();
    expect(copies()).toEqual({ me: [true], other: [] });
  });

  it('never read here: an error, so the page does not say there are none', async () => {
    h.online = false;
    const { result } = renderHook(() => useNotifications({ excludeChat: true }));
    await settle();
    expect(result.current.error).toBeTruthy();
    expect(result.current.savedAt).toBeNull();
  });

  it('the number stays when it could not be counted again', async () => {
    const { result } = renderHook(() => useUnreadCount());
    await waitFor(() => expect(result.current.count).toBe(3));
    h.online = false;
    await act(async () => { await result.current.refetch(); });
    expect(result.current.count).toBe(3);
  });
});
