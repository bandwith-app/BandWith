import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onWebBack } from '../webBack';

/** Safari's Back swipe showed an empty page for 3 seconds: an entry was added while it waited for the page. */
describe('onWebBack', () => {
  let push: ReturnType<typeof vi.spyOn>;
  let leave: ReturnType<typeof vi.spyOn>;
  let stop: () => void = () => undefined;
  const state = () => (window.history.state as { bwBack?: number } | null)?.bwBack ?? 0;
  /** The browser's Back, onto the entry `n` of ours (0: the page as it was opened). */
  const back = (n: number) => {
    window.history.replaceState(n ? { bwBack: n } : null, '');
    window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, '');
    push = vi.spyOn(window.history, 'pushState');
    leave = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (window as unknown as { GestureEvent?: unknown }).GestureEvent;
  });
  const safari = () => Object.assign(window, { GestureEvent: class {} });

  it('Safari: nothing is added while its swipe waits for the page; the entry comes back right after', () => {
    safari();
    const close = vi.fn(() => true);
    stop = onWebBack(close);
    expect(state()).toBe(2);
    push.mockClear();
    back(1);
    expect(close).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(200);
    expect(push).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(state()).toBe(2);
  });

  it('Safari: a second Back before then closes the next layer, and never leaves the app', () => {
    safari();
    const close = vi.fn(() => true);
    stop = onWebBack(close);
    back(1);
    vi.advanceTimersByTime(100);
    back(0);
    expect(close).toHaveBeenCalledTimes(2);
    expect(leave).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(state()).toBe(2);
  });

  it('other browsers: one entry, back at once', () => {
    stop = onWebBack(() => true);
    expect(push).toHaveBeenCalledTimes(1);
    back(0);
    expect(state()).toBe(1);
  });

  it('nothing left to close: the browser leaves, through both entries', () => {
    safari();
    stop = onWebBack(() => false);
    push.mockClear();
    back(1);
    back(0);
    expect(leave).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1000);
    expect(push).not.toHaveBeenCalled();
  });

  it('opened again on an entry of ours (a reload): none is added', () => {
    window.history.replaceState({ bwBack: true }, '');
    push.mockClear();
    stop = onWebBack(() => true);
    expect(push).not.toHaveBeenCalled();
  });
});
