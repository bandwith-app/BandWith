/**
 * Simulator gate 12-18 (Android): after offline → online, the gig's LINEUP read
 * "Could not load the lineup: TypeError: Failed to fetch" until the page was
 * refreshed. The lineup now says it plainly (never the raw error) and loads
 * again by itself: when the connection comes back, and after a short wait if
 * the device already reads as online.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';

const db = vi.hoisted(() => ({
  rows: [
    { user_id: 'u-1', status: 'confirmed', role: 'Guitar' },
    { user_id: 'u-2', status: 'confirmed', role: 'Bass' },
  ],
  /** What the next lineup reads answer: 'ok', a supabase error, or a thrown fetch error. */
  next: [] as ('ok' | 'error' | 'throw')[],
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) =>
      prop === 'then'
        ? (res: (v: unknown) => void, rej: (e: unknown) => void) => {
            const how = db.next.shift() ?? 'ok';
            if (how === 'throw') rej(new TypeError('Failed to fetch'));
            else if (how === 'error') res({ data: null, error: { message: 'TypeError: Failed to fetch' } });
            else res({ data: db.rows, error: null });
          }
        : chain,
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn(async () => ({ data: [], error: null })) } };
});
vi.mock('@/lib/services/payouts', () => ({
  getEventMemberPayouts: vi.fn(async () => ({ data: [], error: null, detailsSupported: true, receiptsSupported: true })),
  markEventPayouts: vi.fn(),
  setMemberPayout: vi.fn(),
}));

import { useEventMembers } from '../useEventMembers';
import { getCacheKey, removeOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { resetLastSyncedForTests } from '@/lib/lastSynced';

const band = {
  id: 'band-1',
  members: [
    { user_id: 'u-1', name: 'Maya Brooks', role: 'admin' },
    { user_id: 'u-2', name: 'Sam Ortiz', role: 'member' },
  ],
};
const opts = { eventId: 'evt-1', bandId: 'band-1', currentUserId: 'u-1', bands: [band], selectedBand: band };
let online = true;

beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  db.next = [];
});

describe('useEventMembers: the lineup failing to load', () => {
  for (const how of ['error', 'throw'] as const) {
    it(`${how === 'error' ? 'a failed read' : 'a thrown fetch'} offline: a plain message, and it loads when back online`, async () => {
      online = false;
      db.next = [how];
      const { result } = renderHook(() => useEventMembers(opts));
      await waitFor(() => expect(result.current.error).not.toBeNull());
      expect(result.current.error).toBe("You're offline. The lineup loads when you're back online.");
      expect(result.current.error).not.toMatch(/fetch|TypeError/i);

      online = true;
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });
      await waitFor(() => expect(result.current.members?.length).toBe(2));
      expect(result.current.error).toBeNull();
    });
  }

  it('failing while online (the connection just came back): a plain message, then it tries again by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    db.next = ['throw'];
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.error).toBe("Couldn't load the lineup. Trying again in a moment.");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    expect(result.current.error).toBeNull();
  });

  it('a gig never opened here with a signal: who is on it, as the list of dates kept them, and no invented fee', async () => {
    const key = getCacheKey('u-1', 'global', 'event_members_map');
    await setOfflineItem(key, { 'evt-1': [{ name: 'Maya Brooks', userId: 'u-1', fee: 180, status: 'confirmed' }, { name: 'Sam Ortiz', userId: 'u-2', status: 'pending' }] });
    localStorage.setItem('bw-last-synced-at', '1798326000000');
    resetLastSyncedForTests();
    online = false;
    db.next = ['throw', 'error'];
    const first = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(first.result.current.error).not.toBeNull());
    first.unmount();
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members).toHaveLength(2));
    expect(result.current.members!.map((m) => [m.name, m.status, m.fee, !!m.feeNotRead])).toEqual([['Maya Brooks', 'confirmed', 180, false], ['Sam Ortiz', 'pending', 0, true]]);
    expect(result.current.savedAt).toBe(1798326000000);
    // Not to pay from: only the lineup as the server has it.
    expect(result.current.stale).toBe(true);

    online = true;
    await act(async () => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(result.current.stale).toBe(false));
    await removeOfflineItem(key);
    localStorage.clear();
    resetLastSyncedForTests();
  });
});
