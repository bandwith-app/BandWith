import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// The bell's number stayed after the notification was opened (owner, Dec 22).
type Row = { id: string; type: string; title: string; read: boolean; data: Record<string, unknown> };
const h = vi.hoisted(() => ({
  answers: [] as Array<(rows: unknown[], incomplete?: boolean) => void>,
  onUpdate: null as null | ((row: unknown) => void),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'me' } }) }));
vi.mock('@/lib/safetyNetPoll', () => ({ startSafetyNetPoll: () => () => {} }));
vi.mock('@/lib/services/notifications', () => ({
  getNotifications: () => new Promise((resolve) => { h.answers.push((rows, incomplete) => resolve({ data: rows, error: null, incomplete })); }),
  getUnreadCount: async () => ({ data: 0, error: null }),
  subscribeToNotifications: (_new: unknown, onUpdate: (row: unknown) => void) => { h.onUpdate = onUpdate; return () => {}; },
  isChatNotificationType: () => false,
}));
vi.mock('@/lib/offline/storage', () => ({
  getCacheKey: () => 'k',
  getOfflineItem: async () => null,
  setOfflineItem: async () => {},
  onCachedRolesChanged: () => () => {},
}));

import { useNotifications } from '../useData';

const row = (read: boolean): Row => ({ id: 'n1', type: 'event_update', title: 'Load-in moved to 5 PM', read, data: { event_id: 'e1' } });
const unread = (list: Array<{ read: boolean }>) => list.filter((n) => !n.read).length;

beforeEach(() => { h.answers = []; h.onUpdate = null; });

describe('the bell after a notification is opened', () => {
  it('a list asked for before the tap and answered after it does not bring the number back', async () => {
    const { result } = renderHook(() => useNotifications({ excludeChat: true }));
    await act(async () => h.answers[0]([row(false)]));
    expect(unread(result.current.notifications)).toBe(1);
    // The app came back to the front: a slow refresh is on its way.
    act(() => { void result.current.refetch(true); });
    await waitFor(() => expect(h.answers).toHaveLength(2));
    // The tap: read at once, saved, and the list asked for again.
    act(() => result.current.setNotifications((l) => l.map((n) => ({ ...n, read: true }))));
    act(() => { void result.current.refetch(); });
    await waitFor(() => expect(h.answers).toHaveLength(3));
    await act(async () => h.answers[2]([row(true)]));
    expect(unread(result.current.notifications)).toBe(0);
    await act(async () => h.answers[1]([row(false)]));
    expect(unread(result.current.notifications)).toBe(0);
  });

  it('a list that is not whole says nothing to the app icon, also right after one that was', async () => {
    const { result } = renderHook(() => useNotifications({ excludeChat: true }));
    await act(async () => h.answers[0]([row(false)]));
    expect(result.current.readAt()).toBeGreaterThan(0);
    act(() => { void result.current.refetch(true); });
    await waitFor(() => expect(h.answers).toHaveLength(2));
    await act(async () => h.answers[1]([row(true)], true));
    expect(result.current.readAt()).toBe(0);
  });
});
