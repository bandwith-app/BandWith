import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { awakeEnds, holdKeepAwake, isKeptAwake } from '../keepAwake';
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
