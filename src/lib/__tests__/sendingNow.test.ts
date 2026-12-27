import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushLiveOutbox, queueLiveOp, type LiveOutboxApi } from '../liveOutbox';
import { oneWent, useSending, whileSending } from '../sendingNow';

describe('what is being sent right now', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('Live’s changes: from when they go to when the server answers, well or not', async () => {
    queueLiveOp('u-1', { kind: 'note', id: 'n1', songId: 's1', anchor: { type: 'song' }, body: 'capo 2', isNew: true });
    let answer = (_: { error: unknown }) => {};
    const api = new Proxy({}, { get: (_t, k) => (k === 'isSessionUser' || k === 'then' ? undefined : () => new Promise((r) => (answer = r))) }) as LiveOutboxApi;
    const { result } = renderHook(() => useSending());
    const run = flushLiveOutbox('u-1', api, { force: true });
    await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
    expect(result.current).toBe(true);
    answer({ error: { status: 503, message: 'busy' } });
    await act(async () => void (await run));
    expect(result.current).toBe(false);
  });

  it('never answered: a minute, counted again from each one that goes', async () => {
    const { result } = renderHook(() => useSending());
    const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    void whileSending(new Promise(() => {}));
    await wait(50_000);
    act(() => oneWent());
    await wait(50_000);
    expect(result.current).toBe(true);
    await wait(11_000);
    expect(result.current).toBe(false);
    // The next one is said as any other.
    let over = () => {};
    void whileSending(new Promise<void>((r) => (over = r)));
    await wait(500);
    expect(result.current).toBe(true);
    over();
    await wait(0);
    expect(result.current).toBe(false);
  });
});
