/** Walk 4-W W1: what was read before the queue wrote is read again once it has. */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const q = vi.hoisted(() => ({ waiting: [] as { id: string; type: string; payload: Record<string, unknown> }[], tell: () => {} }));
vi.mock('@/lib/offline/syncQueue', () => ({
  getPendingMutations: async () => q.waiting,
  subscribeToSyncQueue: (cb: () => void) => {
    q.tell = cb;
    return () => {};
  },
  realEventId: (id: string) => (id === 'offline_1' ? 'real-1' : id),
  tempIdsOf: (m: { id: string }) => [m.id],
}));

import { useWhenSent } from '../offline/useWhenSent';

const change = async (waiting: typeof q.waiting) => {
  q.waiting = waiting;
  await act(async () => q.tell());
};

describe('useWhenSent', () => {
  it('asks again when this gig’s change has gone, not for another’s, nor while it waits', async () => {
    const again = vi.fn();
    q.waiting = [{ id: 'a', type: 'update_event', payload: { eventId: 'e1' } }, { id: 'b', type: 'rsvp', payload: { eventId: 'e2' } }];
    await act(async () => void renderHook(() => useWhenSent('e1', again)));
    await change(q.waiting.slice(0, 1));
    expect(again).not.toHaveBeenCalled();
    await change([]);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('a gig made with no signal: found under its real id too, while it is being sent', async () => {
    const again = vi.fn();
    q.waiting = [{ id: 'offline_1', type: 'create_event', payload: {} }];
    await act(async () => void renderHook(() => useWhenSent('real-1', again)));
    await change([]);
    expect(again).toHaveBeenCalledTimes(1);
  });
});
