/** Dec 26: on a phone the app comes back without the page being given the focus, and Home kept what it had read. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const native = vi.hoisted(() => ({ state: null as null | ((s: { isActive: boolean }) => void) }));
vi.mock('@capacitor/core', async (orig) => ({ ...(await orig<typeof import('@capacitor/core')>()), Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: async (name: string, cb: (s: { isActive: boolean }) => void) => (name === 'appStateChange' && (native.state = cb), { remove: async () => {} }) } }));

import { useBackInFront } from '../useBackInFront';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('back in front', () => {
  it('the app comes back, with no focus event: once per minute at most, never while it is switched off', () => {
    let now = 1_900_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const run = vi.fn();
    const { rerender } = renderHook(({ on }) => useBackInFront(run, 60_000, on), { initialProps: { on: true } });
    const back = (after: number) => {
      now += after;
      native.state?.({ isActive: false });
      native.state?.({ isActive: true });
    };
    back(20_000);
    expect(run).not.toHaveBeenCalled();
    back(45_000);
    expect(run).toHaveBeenCalledTimes(1);
    // The focus of the same return is not a second one.
    window.dispatchEvent(new Event('focus'));
    back(5_000);
    expect(run).toHaveBeenCalledTimes(1);
    rerender({ on: false });
    back(90_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('a clock set back by hand does not stop it', () => {
    let now = 1_900_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const run = vi.fn();
    renderHook(() => useBackInFront(run, 0));
    now -= 3 * 3_600_000;
    native.state?.({ isActive: false });
    native.state?.({ isActive: true });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
