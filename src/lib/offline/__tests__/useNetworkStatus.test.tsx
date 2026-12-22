// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  processSyncQueue: vi.fn(),
  subscribeToSyncQueue: vi.fn(),
  syncPassDone: vi.fn(),
  user: 'u1' as string | null,
}));

vi.mock('../syncQueue', () => ({
  processSyncQueue: mocks.processSyncQueue,
  subscribeToSyncQueue: mocks.subscribeToSyncQueue,
  offlineQueueUser: () => mocks.user,
  syncPassDone: mocks.syncPassDone,
}));

import { useNetworkStatus } from '../useNetworkStatus';
import { SYNC_NOW_EVENT } from '../syncNow';

const result = (over: Record<string, unknown> = {}) => ({ synced: 0, failed: 0, dropped: 0, droppedMutations: [], ...over });

beforeEach(() => {
  mocks.processSyncQueue.mockReset().mockResolvedValue(result());
  mocks.syncPassDone.mockReset().mockResolvedValue(undefined);
  mocks.subscribeToSyncQueue.mockReset().mockReturnValue(() => {});
});

describe('useNetworkStatus', () => {
  it('syncs once on mount, not on every render with an inline callback', async () => {
    const { rerender } = renderHook(() => useNetworkStatus((msg) => void msg));
    for (let i = 0; i < 5; i++) rerender();
    await act(async () => {});
    expect(mocks.processSyncQueue).toHaveBeenCalledTimes(1);
  });

  it('uses the latest callbacks without re-running the sync', async () => {
    mocks.processSyncQueue.mockImplementation(async (toast?: (m: string) => void) => {
      toast?.('done');
      return result({ synced: 1 });
    });
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, result: hook } = renderHook(({ cb }: { cb: (m: string) => void }) => useNetworkStatus(cb), { initialProps: { cb: first } });
    await act(async () => {});
    rerender({ cb: second });
    await act(async () => { await hook.current.triggerSync(); });
    expect(second).toHaveBeenCalledWith('done');
    expect(mocks.processSyncQueue).toHaveBeenCalledTimes(2);
  });

  it('syncs again when the connection comes back', async () => {
    renderHook(() => useNetworkStatus());
    await act(async () => {});
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(mocks.processSyncQueue).toHaveBeenCalledTimes(2);
  });

  it('a manual sync ignores the retry backoff', async () => {
    const { result: hook } = renderHook(() => useNetworkStatus());
    await act(async () => {});
    expect(mocks.processSyncQueue.mock.calls[0][1]).toBeUndefined();
    await act(async () => { await hook.current.triggerSync(); });
    expect(mocks.processSyncQueue.mock.calls[1][1]).toEqual({ force: true });
  });

  it('review L5: a fee save kept behind another one goes after the pass that runs, and forces no other change', async () => {
    renderHook(() => useNetworkStatus());
    await act(async () => {});
    let done: () => void = () => {};
    mocks.syncPassDone.mockReturnValue(new Promise<void>((r) => (done = r)));
    await act(async () => { window.dispatchEvent(new Event(SYNC_NOW_EVENT)); });
    expect(mocks.processSyncQueue).toHaveBeenCalledTimes(1);
    await act(async () => { done(); });
    expect(mocks.processSyncQueue).toHaveBeenCalledTimes(2);
    expect(mocks.processSyncQueue.mock.calls[1][1]).toBeUndefined();
  });

  // Codex rev5 of #703 #5: account A's decline was written, account B signed in before the reply:
  // B's screen and B's name are not used for it.
  it('a pass sent for another account than the one signed in now: nothing of it is shown or told', async () => {
    const sent = [{ eventId: 'ev1', membershipId: 'm1', status: 'declined' }];
    mocks.processSyncQueue.mockResolvedValue(result({ owner: 'u1', rsvpsSent: sent, rsvpRows: [{ eventId: 'ev1', status: 'declined' }], droppedMutations: [{ mutation: { id: 'x', type: 'rsvp', payload: {} }, error: 'e', reason: 'refused' }] }));
    mocks.user = 'u2';
    const dropped = vi.fn();
    const told = vi.fn();
    const rows = vi.fn();
    const { result: hook } = renderHook(() => useNetworkStatus(undefined, dropped, told, rows));
    await act(async () => { await hook.current.triggerSync(); });
    expect(dropped).not.toHaveBeenCalled();
    expect(told).not.toHaveBeenCalled();
    expect(rows).not.toHaveBeenCalled();
    mocks.user = 'u1';
    await act(async () => { await hook.current.triggerSync(); });
    expect(told).toHaveBeenCalledWith(sent);
    expect(rows).toHaveBeenCalled();
  });

  it('reports the changes the queue had to discard', async () => {
    const dropped = [{ mutation: { id: 'm1' }, error: 'rls', reason: 'max_retries' }];
    mocks.processSyncQueue.mockResolvedValue(result({ failed: 1, dropped: 1, droppedMutations: dropped }));
    const onDropped = vi.fn();
    renderHook(() => useNetworkStatus(undefined, onDropped));
    await act(async () => {});
    expect(onDropped).toHaveBeenCalledWith(dropped);
  });

  it('knows how many changes wait for their retry time when the connection comes back', async () => {
    let report: (count: number, retryAt?: number[]) => void = () => {};
    mocks.subscribeToSyncQueue.mockImplementation((cb: typeof report) => ((report = cb), () => {}));
    const { result: hook } = renderHook(() => useNetworkStatus());
    await act(async () => {});
    const now = Date.now();
    // Two waiting: one rejected earlier (retry in 2 minutes), one whose retry time has passed.
    act(() => report(2, [now + 120_000, now - 1_000]));
    expect(hook.current.pendingSyncCount).toBe(2);
    expect(hook.current.retryLaterCount).toBe(1);
    act(() => report(0, []));
    expect(hook.current.retryLaterCount).toBe(0);
  });
});
