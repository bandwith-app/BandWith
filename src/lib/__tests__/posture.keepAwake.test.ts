import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { awakeEnds, holdKeepAwake, isKeptAwake, keepAppAwake } from '../keepAwake';
import { useKeepAwake } from '../posture';

// Owner, 12-11: the screen stays on while practising, never once the app is
// in the background.
const posts: unknown[] = [];
const last = () => posts[posts.length - 1];
let visibility: DocumentVisibilityState = 'visible';
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
};
beforeEach(() => {
  posts.length = 0;
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  (window as unknown as { webkit: unknown }).webkit = { messageHandlers: { bwKeepAwake: { postMessage: (v: unknown) => posts.push(v) } } };
});
afterEach(() => {
  delete (window as unknown as { webkit?: unknown }).webkit;
  vi.restoreAllMocks();
});

describe('keep awake and the app in the background', () => {
  it('lets the screen sleep in the background and takes it back on return', () => {
    const { unmount } = renderHook(() => useKeepAwake(true));
    expect(last()).toBe(true);
    setVisibility('hidden');
    expect(last()).toBe(false);
    setVisibility('visible');
    expect(last()).toBe(true);
    unmount();
    expect(last()).toBe(false);
  });

  it('coming back with nothing holding it leaves the screen free to sleep', () => {
    const { unmount } = renderHook(() => useKeepAwake(true));
    unmount();
    posts.length = 0;
    setVisibility('hidden');
    setVisibility('visible');
    expect(posts.filter((p) => p === true)).toEqual([]);
  });
});

describe('when nobody holds the screen any more', () => {
  it('is said when the last one lets go, and at once when nobody does', async () => {
    const said = vi.fn();
    const [live, player] = [holdKeepAwake(), holdKeepAwake()];
    void awakeEnds().then(said);
    live();
    await Promise.resolve();
    expect([said.mock.calls.length, isKeptAwake()]).toEqual([0, true]);
    player();
    await Promise.resolve();
    expect([said.mock.calls.length, isKeptAwake()]).toEqual([1, false]);
    await awakeEnds();
  });
});

// Owner, Dec 26: with BandWith open no device ever goes to sleep, whatever the page.
describe('the whole app', () => {
  it('holds the screen on every page, and only in front', () => {
    const letGo = keepAppAwake();
    expect(last()).toBe(true);
    const { unmount } = renderHook(() => useKeepAwake(true));
    unmount();
    expect(last()).toBe(true);
    expect(document.documentElement.dataset.bwKeepAwake).toBe('1');
    setVisibility('hidden');
    expect(last()).toBe(false);
    setVisibility('visible');
    expect(last()).toBe(true);
    letGo();
    expect(last()).toBe(false);
  });

  it('is not somebody playing: what waits for the end of the music is not held up', async () => {
    const letGo = keepAppAwake();
    expect(isKeptAwake()).toBe(false);
    await awakeEnds();
    const live = holdKeepAwake();
    expect(isKeptAwake()).toBe(true);
    live();
    expect(isKeptAwake()).toBe(false);
    letGo();
  });

  it('a browser that takes the lock back, or gives it only after a touch, is asked again', async () => {
    delete (window as unknown as { webkit?: unknown }).webkit;
    let taken: () => void = () => {};
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error('needs a touch'))
      .mockImplementation(async () => ({ release: async () => {}, addEventListener: (_: string, l: () => void) => void (taken = l) }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const letGo = keepAppAwake();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    document.dispatchEvent(new Event('pointerdown'));
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    document.dispatchEvent(new Event('pointerdown'));
    expect(request).toHaveBeenCalledTimes(2);
    taken();
    document.dispatchEvent(new Event('pointerdown'));
    expect(request).toHaveBeenCalledTimes(3);
    letGo();
    delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
  });
});
