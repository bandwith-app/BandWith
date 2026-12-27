import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { set, scrim, env } = vi.hoisted(() => ({ set: vi.fn((_o: { color: string }) => Promise.resolve()), scrim: vi.fn(() => Promise.resolve()), env: { platform: 'android' } }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => env.platform !== 'web', getPlatform: () => env.platform },
  registerPlugin: () => ({ set, scrim }),
}));

import { navigationScrimBack, syncAndroidBackdrop, topSurfaceColor, resetAndroidBackdropForTests, resyncBackdropAfterSplash, SETTLE_MS } from '../androidBackdrop';

const flushFrames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));

/**
 * The strip above the web view (Android, System WebView older than 140): it
 * takes the colour at the top of the page, so Stage mode's black (and its full
 * screen) no longer has a white band over it.
 */
describe('androidBackdrop', () => {
  beforeEach(() => {
    env.platform = 'android';
    set.mockClear();
    resetAndroidBackdropForTests();
    document.body.innerHTML = '';
    document.body.style.backgroundColor = 'rgb(229, 227, 224)';
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('reads the first solid surface under the top of the page, looking through see-through layers', () => {
    const stage = document.createElement('div');
    stage.style.backgroundColor = 'rgb(0, 0, 0)';
    const line = document.createElement('span');
    stage.appendChild(line);
    // A sheet's scrim over Stage mode: see-through, so the black under it counts.
    const scrim = document.createElement('div');
    scrim.style.backgroundColor = 'rgba(0, 0, 0, 0.3)';
    document.body.append(stage, scrim);
    expect(topSurfaceColor(() => [scrim, line, stage, document.body])).toBe('#000000');
    // Nothing there: the page's own background.
    expect(topSurfaceColor(() => [])).toBe('#e5e3e0');
  });

  it('gives the native backdrop the colour at the top, once per change', async () => {
    const stage = document.createElement('div');
    stage.style.backgroundColor = 'rgb(0, 0, 0)';
    document.body.appendChild(stage);
    syncAndroidBackdrop(() => [stage]);
    await flushFrames();
    expect(set).toHaveBeenCalledWith({ color: '#000000' });
    syncAndroidBackdrop(() => [stage]);
    await flushFrames();
    expect(set).toHaveBeenCalledTimes(1);
    stage.remove();
    syncAndroidBackdrop(() => []);
    await flushFrames();
    expect(set).toHaveBeenLastCalledWith({ color: '#e5e3e0' });
  });

  it('a page that was still sliding in is read again once it has come to rest', async () => {
    const gig = document.createElement('div');
    gig.style.backgroundColor = 'rgb(215, 255, 60)';
    let top: Element[] = [];
    syncAndroidBackdrop(() => top);
    await flushFrames();
    expect(set).toHaveBeenLastCalledWith({ color: '#e5e3e0' });
    document.body.appendChild(gig);
    top = [gig];
    await vi.waitFor(() => expect(set).toHaveBeenLastCalledWith({ color: '#d7ff3c' }), { timeout: SETTLE_MS + 1500 });
  });

  // Release checklist P10: a black strip behind the Android status bar on
  // Home. The first sync ran while the launch splash (#050505) covered the
  // page, and nothing synced again once it was gone.
  it('takes the page colour again when the launch splash is gone', async () => {
    const splash = document.createElement('div');
    splash.style.backgroundColor = 'rgb(5, 5, 5)';
    document.body.appendChild(splash);
    let top: Element[] = [splash];
    resyncBackdropAfterSplash(() => top);
    syncAndroidBackdrop(() => top);
    await flushFrames();
    expect(set).toHaveBeenLastCalledWith({ color: '#050505' });
    splash.remove();
    top = [];
    window.dispatchEvent(new Event('bw:splash-gone'));
    await flushFrames();
    expect(set).toHaveBeenLastCalledWith({ color: '#e5e3e0' });
  });

  it('stays the splash\'s black over the light app behind it (the keyboard of the system PIN page)', async () => {
    const w = window as unknown as { __bwSplash?: unknown };
    w.__bwSplash = { still: true };
    syncAndroidBackdrop(() => []);
    await flushFrames();
    delete w.__bwSplash;
    expect(set).toHaveBeenLastCalledWith({ color: '#050505' });
  });

  it('asks for the veil behind the navigation buttons on Android only', () => {
    scrim.mockClear();
    navigationScrimBack();
    expect(scrim).toHaveBeenCalledTimes(1);
    env.platform = 'ios';
    navigationScrimBack();
    expect(scrim).toHaveBeenCalledTimes(1);
  });

  it('does nothing on iOS or the web (they draw under the bars)', async () => {
    for (const p of ['ios', 'web']) {
      env.platform = p;
      syncAndroidBackdrop(() => []);
      await flushFrames();
    }
    expect(set).not.toHaveBeenCalled();
  });
});
