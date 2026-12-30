// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

// Codex review 12-13 A4: a save that hung (4–4.5 s, venue Wi-Fi) reports
// "offline" while the device still says online. No `online` event ever
// comes for that, so the app stayed offline for good: no sync, no refresh.
const mocks = vi.hoisted(() => ({ process: vi.fn() }));
vi.mock('@/lib/offline/syncQueue', () => ({
  processSyncQueue: mocks.process,
  subscribeToSyncQueue: (cb: (n: number, r: number[]) => void) => {
    cb(1, []);
    return () => {};
  },
}));

import { useNetworkStatus, reportNetworkStatus, getIsNetworkOnline, SERVER_PROBE_MS } from '@/lib/offline/useNetworkStatus';
import { answerNotingFetch, setServerProbe } from '@/lib/offline/networkState';

const probe = vi.fn<() => Promise<boolean>>();

beforeEach(() => {
  vi.useFakeTimers();
  mocks.process.mockReset();
  mocks.process.mockResolvedValue({ synced: 0, failed: 0, dropped: 0, droppedMutations: [] });
  probe.mockReset();
  setServerProbe(probe);
  reportNetworkStatus(true);
});
afterEach(() => {
  cleanup();
  setServerProbe(null);
  vi.useRealTimers();
});

const mount = async () => {
  const hook = renderHook(() => useNetworkStatus());
  await act(async () => { await vi.advanceTimersByTimeAsync(10); });
  return hook;
};

describe('offline after a hung request, device still online', () => {
  it('asks the server now and then; its answer sets the app back online and sends the waiting changes', async () => {
    probe.mockResolvedValue(false);
    const { result } = await mount();
    act(() => reportNetworkStatus(false));
    expect(result.current.isOnline).toBe(false);
    const passes = mocks.process.mock.calls.length;
    // The server doesn't answer yet: still offline, nothing sent.
    await act(async () => { await vi.advanceTimersByTimeAsync(SERVER_PROBE_MS + 10); });
    expect(probe).toHaveBeenCalled();
    expect(result.current.isOnline).toBe(false);
    expect(mocks.process.mock.calls.length).toBe(passes);
    // Now it answers.
    probe.mockResolvedValue(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(SERVER_PROBE_MS + 10); });
    expect(result.current.isOnline).toBe(true);
    expect(getIsNetworkOnline()).toBe(true);
    expect(mocks.process.mock.calls.length).toBe(passes + 1);
    // And the retry timer runs again while changes wait.
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
    expect(mocks.process.mock.calls.length).toBeGreaterThan(passes + 1);
  });

  it('any answer from the server (a later read or the hung save landing) ends it at once', async () => {
    const { result } = await mount();
    act(() => reportNetworkStatus(false));
    const f = answerNotingFetch(async () => new Response('{}', { status: 401 }));
    await act(async () => { await f('https://x.supabase.co/rest/v1/events'); });
    expect(result.current.isOnline).toBe(true);
  });

  it('"Try again" asks the server first, then sends', async () => {
    probe.mockResolvedValue(true);
    const { result } = await mount();
    act(() => reportNetworkStatus(false));
    await act(async () => { await result.current.triggerSync(); });
    expect(probe).toHaveBeenCalledTimes(1);
    expect(result.current.isOnline).toBe(true);
    expect(mocks.process).toHaveBeenLastCalledWith(expect.anything(), { force: true });
    // One forced pass, not a plain one first (that would leave changes in backoff).
    expect(mocks.process.mock.calls.filter((c) => c[1]?.force)).toHaveLength(1);
  });

  it('"Send now" while online sends at once, without asking the server first', async () => {
    const { result } = await mount();
    await act(async () => { await result.current.triggerSync(); });
    expect(probe).not.toHaveBeenCalled();
    expect(mocks.process).toHaveBeenLastCalledWith(expect.anything(), { force: true });
  });

  it('device offline (airplane mode): no probe, only the device brings it back', async () => {
    const { result } = await mount();
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    await act(async () => { window.dispatchEvent(new Event('offline')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(SERVER_PROBE_MS * 3); });
    expect(probe).not.toHaveBeenCalled();
    expect(result.current.isOnline).toBe(false);
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    await act(async () => { window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(10); });
    expect(result.current.isOnline).toBe(true);
  });
});

// (Last: the time of the last return is the page's own, and stays.)
describe('coming back in front', () => {
  // Antonio's Samsung, 12-29: a request hung while the app was behind others.
  it('lost just as the app comes back: the server is asked at once, not 15 seconds later', async () => {
    probe.mockResolvedValue(true);
    const { result } = await mount();
    document.dispatchEvent(new Event('visibilitychange'));
    act(() => reportNetworkStatus(false));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(probe).toHaveBeenCalledTimes(1);
    expect(result.current.isOnline).toBe(true);
  });

  it('the first question gone before the phone’s network was up: asked once more, before a word is said', async () => {
    probe.mockResolvedValueOnce(false).mockResolvedValue(true);
    const { result } = await mount();
    document.dispatchEvent(new Event('visibilitychange'));
    act(() => reportNetworkStatus(false));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(result.current.isOnline).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    expect(probe).toHaveBeenCalledTimes(2);
    expect(result.current.isOnline).toBe(true);
  });

  it('left again in the meantime: on the way back it is asked twice too', async () => {
    probe.mockResolvedValue(false);
    const { result } = await mount();
    document.dispatchEvent(new Event('visibilitychange'));
    act(() => reportNetworkStatus(false));
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    document.dispatchEvent(new Event('visibilitychange'));
    const asked = probe.mock.calls.length;
    probe.mockResolvedValue(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(4_100); });
    expect(probe.mock.calls.length).toBe(asked + 1);
    expect(result.current.isOnline).toBe(true);
  });
});
