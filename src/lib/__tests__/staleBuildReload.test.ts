import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installStaleBuildReload, isReloadingForNewBuild, loadOrWaitForReload, LEAVING_SLOWLY_MS, LEAVING_WAIT_MS, RELOAD_REFUSED_AFTER_MS, STALE_RELOAD_KEY } from '../staleBuildReload';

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
  vi.useFakeTimers();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});
const wait = (ms = LEAVING_WAIT_MS) => vi.advanceTimersByTime(ms);

describe('a tab left open across a web release', () => {
  it('reloads once instead of throwing the old file error', () => {
    install();
    const e = preloadError();
    wait();
    expect(reloads).toBe(1);
    expect(e.defaultPrevented).toBe(true);
    expect(isReloadingForNewBuild()).toBe(true);
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBe(String(clock));
  });

  it('the CSS and then the JS of the same part fail: still one reload', () => {
    install();
    preloadError();
    const second = preloadError();
    wait();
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
    {
      install();
      preloadError();
      wait();
      const reject = () => {
        const e = new Event('unhandledrejection', { cancelable: true });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      };
      expect(reject()).toBe(true);
      vi.advanceTimersByTime(RELOAD_REFUSED_AFTER_MS);
      expect(isReloadingForNewBuild()).toBe(false);
      expect(reject()).toBe(false);
    }
  });

  it('the reload refused: the screen that waited shows the loader\'s own error, and the question is not asked again within a minute', async () => {
    install();
    const said: string[] = [];
    const say = (e: Error) => said.push(e.message);
    preloadError();
    void loadOrWaitForReload(async () => undefined).catch(say);
    // As `.then((m) => ({ default: m.X }))` breaks on it.
    void loadOrWaitForReload(async () => (undefined as unknown as { X: unknown }).X).catch(say);
    await vi.advanceTimersByTimeAsync(LEAVING_WAIT_MS + RELOAD_REFUSED_AFTER_MS - 100);
    expect(said).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    const why = 'Unable to preload CSS for /assets/AuthenticatedApp-B-bub7eg.css';
    expect(said).toEqual([why, why]);
    preloadError();
    wait();
    expect(reloads).toBe(1);
  });

  it('fails again right after the reload: a real fault, shown and reported, no loop', () => {
    sessionStorage.setItem(STALE_RELOAD_KEY, String(clock - 5_000));
    install();
    const e = preloadError();
    wait();
    expect(reloads).toBe(0);
    expect(e.defaultPrevented).toBe(false);
    expect(isReloadingForNewBuild()).toBe(false);
  });

  it('the next release, later in the same tab: reloads again', () => {
    sessionStorage.setItem(STALE_RELOAD_KEY, String(clock - 10 * 60_000));
    install();
    preloadError();
    wait();
    expect(reloads).toBe(1);
  });

  it('offline: the file is missing for lack of signal, not a release; a reload would only show the browser\'s offline page', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    install();
    const e = preloadError();
    wait();
    expect(reloads).toBe(0);
    expect(e.defaultPrevented).toBe(false);
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBeNull();
    online.mockRestore();
  });

  it('native apps carry their files inside: never reloaded', () => {
    install(true);
    const e = preloadError();
    wait();
    expect(reloads).toBe(0);
    expect(e.defaultPrevented).toBe(false);
  });

  it('a page being left cancelled the file: no reload before it goes, and a release right after still gets one', () => {
    install();
    preloadError();
    expect(reloads).toBe(0);
    window.dispatchEvent(new Event('pagehide'));
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBeNull();
    stop(); // the page is gone, its timers with it
    wait(1000);
    expect(reloads).toBe(0);
    install();
    preloadError();
    wait();
    expect(reloads).toBe(1);
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBe(String(clock));
  });

  it('the next page is slow to answer: waited for; it never comes (a mail link), the missing file still reloads', () => {
    install();
    window.dispatchEvent(new Event('beforeunload'));
    preloadError();
    wait(LEAVING_SLOWLY_MS - 100);
    expect(reloads).toBe(0);
    wait(100);
    expect(reloads).toBe(1);
  });

  it('the person leaves just after the file failed: the page they asked for is waited for too', () => {
    install();
    preloadError();
    wait(200);
    clock += 200;
    window.dispatchEvent(new Event('beforeunload'));
    wait(LEAVING_SLOWLY_MS - 100);
    expect(reloads).toBe(0);
    wait(100);
    expect(reloads).toBe(1);
  });

  it('"Leave site?" cancelled a while ago: a missing file reloads as quickly as ever', () => {
    install();
    window.dispatchEvent(new Event('beforeunload'));
    clock += LEAVING_SLOWLY_MS;
    preloadError();
    wait();
    expect(reloads).toBe(1);
  });

  it('back from the page it was left for (kept by the browser): one reload, written down again so it never loops', () => {
    install();
    preloadError();
    window.dispatchEvent(new Event('pagehide'));
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBeNull();
    wait();
    expect(reloads).toBe(1);
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBe(String(clock));
  });

  it('the clock set back meanwhile: never waits longer than a slow page takes', () => {
    install();
    window.dispatchEvent(new Event('beforeunload'));
    clock -= 3_600_000;
    preloadError();
    wait(LEAVING_SLOWLY_MS);
    expect(reloads).toBe(1);
  });

  it('the signal goes during the wait: no reload, then or later, and the screen that waited shows its error', async () => {
    install();
    const failed: string[] = [];
    preloadError();
    const say = (e: Error) => { failed.push(e.message); };
    void loadOrWaitForReload(async () => undefined).catch(say);
    void loadOrWaitForReload(async () => { throw new TypeError('undefined has no X'); }).catch(say);
    await vi.advanceTimersByTimeAsync(LEAVING_WAIT_MS - 1);
    expect(failed).toEqual([]);
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(reloads).toBe(0);
    expect(isReloadingForNewBuild()).toBe(false);
    const why = 'Unable to preload CSS for /assets/AuthenticatedApp-B-bub7eg.css';
    expect(failed).toEqual([why, why]);
    expect(sessionStorage.getItem(STALE_RELOAD_KEY)).toBeNull();
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(LEAVING_SLOWLY_MS);
    expect(reloads).toBe(0);
    // A file missing once the signal is back is a release: it still gets its reload.
    preloadError();
    wait();
    expect(reloads).toBe(1);
    online.mockRestore();
  });
});
