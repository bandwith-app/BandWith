import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  UNDO_MS,
  scheduleDelete,
  undoDelete,
  flushDeletes,
  pendingDeletes,
  deleteFailure,
  dismissDeleteFailure,
  installDeleteFlush,
  resetDeferredDeletes,
} from '@/lib/deferredDelete';

const item = (key: string, result: { error: Error | null } = { error: null }) => ({
  key,
  label: `Song ${key}`,
  run: vi.fn(async () => result),
  restore: vi.fn(),
});

beforeEach(() => {
  vi.useFakeTimers();
  resetDeferredDeletes();
});
afterEach(() => {
  resetDeferredDeletes();
  vi.useRealTimers();
});

describe('Undo instead of "Are you sure?" (U2.5, option A)', () => {
  it('the real delete runs only when the 10 seconds are up', async () => {
    const d = item('a');
    scheduleDelete(d);
    expect(pendingDeletes().map((p) => p.key)).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
    expect(d.run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(d.run).toHaveBeenCalledTimes(1);
    expect(d.restore).not.toHaveBeenCalled();
    expect(pendingDeletes()).toEqual([]);
    expect(UNDO_MS).toBe(10_000);
  });

  it('Undo cancels it: nothing is deleted and the row comes back', async () => {
    const d = item('a');
    scheduleDelete(d);
    expect(undoDelete('a')).toBe(true);
    expect(d.restore).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(d.run).not.toHaveBeenCalled();
    expect(pendingDeletes()).toEqual([]);
    // Too late: already gone.
    expect(undoDelete('a')).toBe(false);
  });

  it('the same item twice is one delete', async () => {
    const d = item('a');
    scheduleDelete(d);
    scheduleDelete(d);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(d.run).toHaveBeenCalledTimes(1);
  });

  it('flush runs every waiting delete at once (screen closed, logout, band switch)', async () => {
    const a = item('a');
    const b = item('b');
    scheduleDelete(a);
    scheduleDelete(b);
    await flushDeletes();
    expect(a.run).toHaveBeenCalledTimes(1);
    expect(b.run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(a.run).toHaveBeenCalledTimes(1);
    expect(pendingDeletes()).toEqual([]);
  });

  it('the app going to the background flushes at once', async () => {
    const uninstall = installDeleteFlush();
    const d = item('a');
    scheduleDelete(d);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(d.run).toHaveBeenCalledTimes(1);

    const e = item('e');
    scheduleDelete(e);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    expect(e.run).toHaveBeenCalledTimes(1);
    uninstall();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });

  it('coming back to the app does not flush', async () => {
    const uninstall = installDeleteFlush();
    const d = item('a');
    scheduleDelete(d);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(d.run).not.toHaveBeenCalled();
    uninstall();
  });

  it('a delete that fails (offline, not allowed) brings the row back and says so', async () => {
    const d = item('a', { error: new Error('Failed to fetch') });
    scheduleDelete(d);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(d.restore).toHaveBeenCalledTimes(1);
    expect(deleteFailure()).toEqual({ key: 'a', label: 'Song a', error: new Error('Failed to fetch') });
    dismissDeleteFailure();
    expect(deleteFailure()).toBeNull();
  });

  it('a delete that throws is restored the same way', async () => {
    const d = { key: 'a', label: 'Amp', run: vi.fn(async () => { throw new Error('boom'); }), restore: vi.fn() };
    scheduleDelete(d);
    await flushDeletes();
    expect(d.restore).toHaveBeenCalledTimes(1);
    expect(deleteFailure()?.error).toEqual(new Error('boom'));
  });

  it('a restore that throws (its screen is gone) still reports the failure', async () => {
    const d = {
      key: 'a', label: 'Amp',
      run: vi.fn(async () => ({ error: new Error('offline') })),
      restore: vi.fn(() => { throw new Error('unmounted'); }),
    };
    scheduleDelete(d);
    await flushDeletes();
    expect(deleteFailure()?.label).toBe('Amp');
  });
});
