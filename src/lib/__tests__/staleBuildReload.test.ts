import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installStaleBuildReload, isReloadingForNewBuild, RELOAD_REFUSED_AFTER_MS, STALE_RELOAD_KEY } from '../staleBuildReload';

/**
 * client_errors id 2 (2026-12-05, web, build 202611262018): a tab opened
 * before the 12-04 web release signed in, the old AuthenticatedApp files were
 * gone (404) and Vite's loader threw "Unable to preload CSS for
 * /assets/AuthenticatedApp-B-bub7eg.css": "Something went wrong" instead of
 * the app. One reload brings the new build.
 */
const preloadError = () => {
  const e = new Event('vite:preloadError', { cancelable: true }) as Event & { payload?: unknown };
  e.payload = new Error('Unable to preload CSS for /assets/AuthenticatedApp-B-bub7eg.css');
  window.dispatchEvent(e);
  return e;
};

let stop: () => void = () => {};
let reloads = 0;
let clock = 1_000_000;
const install = (native = false) => {
  stop = installStaleBuildReload({ reload: () => reloads++, now: () => clock, native });
};

beforeEach(() => {
  sessionStorage.clear();
  reloads = 0;
  clock = 1_000_000;
});
afterEach(() => stop());

describe('a tab left open across a web release', () => {
  it('reloads once instead of throwing the old file error', () => {
    install();
    const e = preloadError();
    expect(reloads).toBe(1);
    expect(e.defaultPrevented).toBe(true);
    expect(isReloadingForNewBuild()).toBe(true);
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBe(String(clock));
  });

  it('the CSS and then the JS of the same part fail: still one reload', () => {
    install();
    preloadError();
    const second = preloadError();
    expect(reloads).toBe(1);
    expect(second.defaultPrevented).toBe(true);
  });

  it('a library part cut by that reload (@capacitor/app web): not an error while reloading, an error otherwise', () => {
    install();
    const reject = () => {
      const e = new Event('unhandledrejection', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(reject()).toBe(false);
    preloadError();
    expect(reject()).toBe(true);
    stop();
    expect(reject()).toBe(false);
  });

  it('the reload refused ("Leave site?" → Cancel, a form with changes): the app stays, its errors count again', () => {
    vi.useFakeTimers();
    try {
      install();
      preloadError();
      const reject = () => {
        const e = new Event('unhandledrejection', { cancelable: true });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      };
      expect(reject()).toBe(true);
      vi.advanceTimersByTime(RELOAD_REFUSED_AFTER_MS);
      expect(isReloadingForNewBuild()).toBe(false);
      expect(reject()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails again right after the reload: a real fault, shown and reported, no loop', () => {
    sessionStorage.setItem(STALE_RELOAD_KEY, String(clock - 5_000));
    install();
    const e = preloadError();
    expect(reloads).toBe(0);
    expect(e.defaultPrevented).toBe(false);
    expect(isReloadingForNewBuild()).toBe(false);
  });

  it('the next release, later in the same tab: reloads again', () => {
    sessionStorage.setItem(STALE_RELOAD_KEY, String(clock - 10 * 60_000));
    install();
    preloadError();
    expect(reloads).toBe(1);
  });

  it('offline: the file is missing for lack of signal, not a release; a reload would only show the browser\'s offline page', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    install();
    const e = preloadError();
    expect(reloads).toBe(0);
    expect(e.defaultPrevented).toBe(false);
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBeNull();
    online.mockRestore();
  });

  it('native apps carry their files inside: never reloaded', () => {
    install(true);
    const e = preloadError();
    expect(reloads).toBe(0);
    expect(e.defaultPrevented).toBe(false);
  });
});
