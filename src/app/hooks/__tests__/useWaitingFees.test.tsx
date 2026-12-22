// @vitest-environment jsdom
// Review M2 of 12-20 #118(b): a second offline edit starts from the first one, not from the
// fees the server still has; once they are sent, the fees are read again.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ waiting: null as unknown, tell: () => {}, stop: vi.fn() }));
vi.mock('@/lib/offline/syncQueue', () => ({
  waitingFees: async () => mocks.waiting,
  subscribeToSyncQueue: (cb: () => void) => {
    mocks.tell = cb;
    cb();
    return mocks.stop;
  },
}));

import { useWaitingFees } from '../useWaitingFees';
import { withWaitingFees } from '@/lib/services/eventFees';

const queueSays = (waiting: unknown) => act(async () => { mocks.waiting = waiting; mocks.tell(); });
beforeEach(() => { mocks.waiting = null; mocks.stop.mockClear(); });

describe('useWaitingFees', () => {
  it('follows the queue, and says when its fees were sent', async () => {
    const onSent = vi.fn();
    const { result, unmount } = renderHook(() => useWaitingFees('e1', onSent));
    await act(async () => {});
    expect(result.current).toBeNull();
    const waiting = { gig: 1050, members: new Map([['leo', 250]]) };
    await queueSays(waiting);
    expect(result.current).toBe(waiting);
    expect(onSent).not.toHaveBeenCalled();
    await queueSays(null);
    expect(result.current).toBeNull();
    expect(onSent).toHaveBeenCalledTimes(1);
    unmount();
    expect(mocks.stop).toHaveBeenCalled();
  });

  it('second review (4): another tab changed the queue: read again when this one is back in front', async () => {
    const { result } = renderHook(() => useWaitingFees('e1'));
    await act(async () => {});
    mocks.waiting = { members: new Map([['leo', 250]]) };
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(result.current).toBe(mocks.waiting);
  });

  it('the lineup shows the waiting fee, and only that one moves', () => {
    const lineup = [{ userId: 'marta', fee: 300 }, { userId: 'leo', fee: 200 }, { userId: null, fee: 90 }];
    expect(withWaitingFees(lineup, { members: new Map([['leo', 250]]) })).toEqual([{ userId: 'marta', fee: 300 }, { userId: 'leo', fee: 250 }, { userId: null, fee: 90 }]);
    expect(withWaitingFees(lineup, null)).toBe(lineup);
  });
});
