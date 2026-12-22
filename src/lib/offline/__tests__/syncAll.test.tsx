import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

// Final audit of the offline queue (12-22), M1: "Try again" and "Send now" ran a pass of their own, so
// an invite answer refused in it was said to nobody and the admins never heard of the ones it sent.
const h = vi.hoisted(() => ({ pass: vi.fn(), dropped: [{ error: 'BW_RSVP_SUPERSEDED' }], sent: [{ eventId: 'e1' }] }));
vi.mock('../syncQueue', () => ({
  processSyncQueue: h.pass, subscribeToSyncQueue: () => () => {}, syncPassDone: async () => {}, offlineQueueUser: () => 'u1',
}));
import { useNetworkStatus } from '../useNetworkStatus';
import { syncAll } from '../syncAll';

beforeEach(() => h.pass.mockReset().mockResolvedValue({ owner: 'u1', droppedMutations: h.dropped, rsvpsSent: h.sent, rsvpRows: [] }));

it('goes through the app’s own pass, forced, and waits for it', async () => {
  const dropped = vi.fn();
  const sent = vi.fn();
  const { unmount } = renderHook(() => useNetworkStatus(undefined, dropped, sent));
  await waitFor(() => expect(h.pass).toHaveBeenCalledTimes(1));
  dropped.mockClear();
  sent.mockClear();
  await syncAll();
  expect(h.pass).toHaveBeenCalledTimes(2);
  expect(h.pass.mock.calls[1][1]).toEqual({ force: true });
  expect(dropped).toHaveBeenCalledWith(h.dropped);
  expect(sent).toHaveBeenCalledWith(h.sent);
  unmount();
});

it('no app to run it: the queue sends by itself', async () => {
  await syncAll();
  expect(h.pass).toHaveBeenCalledTimes(1);
});
