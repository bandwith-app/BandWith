import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { LIVE_V2_ATTR, STAGE_FULL_ATTR, useLiveOwnsScreen, useStageFullScreen } from './stageChrome';

const html = () => document.documentElement;
afterEach(() => cleanup());

describe('the full-screen layout has two owners: the Full screen choice and live v2', () => {
  it('live v2 takes the full-screen layout and lets it go on close', () => {
    const live = renderHook(({ on }) => useLiveOwnsScreen(on), { initialProps: { on: true } });
    expect(html().hasAttribute(STAGE_FULL_ATTR)).toBe(true);
    expect(html().hasAttribute(LIVE_V2_ATTR)).toBe(true);
    live.unmount();
    expect(html().hasAttribute(STAGE_FULL_ATTR)).toBe(false);
    expect(html().hasAttribute(LIVE_V2_ATTR)).toBe(false);
  });

  it('leaving Full screen while live v2 is open keeps the layout; closing live then removes it', () => {
    const full = renderHook(({ on }) => useStageFullScreen(on), { initialProps: { on: true } });
    const live = renderHook(({ on }) => useLiveOwnsScreen(on), { initialProps: { on: true } });
    full.rerender({ on: false });
    expect(html().hasAttribute(STAGE_FULL_ATTR)).toBe(true);
    live.rerender({ on: false });
    expect(html().hasAttribute(STAGE_FULL_ATTR)).toBe(false);
    full.unmount();
    live.unmount();
  });

  it('closing live v2 while Full screen stays on keeps the layout for the choice', () => {
    const full = renderHook(() => useStageFullScreen(true));
    const live = renderHook(() => useLiveOwnsScreen(true));
    live.unmount();
    expect(html().hasAttribute(STAGE_FULL_ATTR)).toBe(true);
    expect(html().hasAttribute(LIVE_V2_ATTR)).toBe(false);
    full.unmount();
    expect(html().hasAttribute(STAGE_FULL_ATTR)).toBe(false);
  });

  it('live v2 off: nothing is marked', () => {
    renderHook(() => useLiveOwnsScreen(false));
    expect(html().hasAttribute(STAGE_FULL_ATTR)).toBe(false);
    expect(html().hasAttribute(LIVE_V2_ATTR)).toBe(false);
  });
});
