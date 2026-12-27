import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRegiaMediaKeys } from '../useRegiaMediaKeys';
import type { StageRegia } from '../useStageRegia';

// The lock screen, a headset, the computer's keys: the card's own button, wherever it is pressed.
const handlers: Record<string, (() => void) | null> = {};
Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { setActionHandler: (a: string, h: (() => void) | null) => (handlers[a] = h) } });
beforeEach(() => Object.keys(handlers).forEach((k) => delete handlers[k]));
const regia = (over: Partial<StageRegia>) => ({ on: true, loadedId: 'r1', status: 'playing', silenced: false, toggle: vi.fn(), pause: vi.fn(), ...over }) as unknown as StageRegia;

describe('pause and play from outside the app', () => {
  it('pause is a pause somebody asked for; play goes on; silent, play is Back in sync', () => {
    const playing = regia({});
    const hook = renderHook(({ r }) => useRegiaMediaKeys(r), { initialProps: { r: playing } });
    handlers.pause!();
    expect(playing.pause).toHaveBeenCalledTimes(1);
    handlers.play!();
    expect(playing.toggle).not.toHaveBeenCalled();
    for (const over of [{ status: 'paused' }, { silenced: true }] as Partial<StageRegia>[]) {
      const r = regia(over);
      hook.rerender({ r });
      handlers.play!();
      expect(r.toggle).toHaveBeenCalledTimes(1);
    }
  });

  it('rehearsals: the band pauses and resumes with it, never the file alone', () => {
    const r = regia({});
    const band = { paused: false, press: vi.fn() };
    const hook = renderHook(({ b }) => useRegiaMediaKeys(r, b), { initialProps: { b: band } });
    handlers.pause!();
    expect(band.press).toHaveBeenCalledTimes(1);
    expect(r.pause).not.toHaveBeenCalled();
    hook.rerender({ b: { ...band, paused: true } });
    handlers.pause!();
    expect(band.press).toHaveBeenCalledTimes(1);
    handlers.play!();
    expect(band.press).toHaveBeenCalledTimes(2);
  });

  it('not the stage manager, or nothing loaded: the keys are left alone', () => {
    const hook = renderHook(({ r }) => useRegiaMediaKeys(r), { initialProps: { r: regia({ on: false }) } });
    expect(handlers).toEqual({});
    hook.rerender({ r: regia({}) });
    expect(handlers.pause).toBeTypeOf('function');
    hook.rerender({ r: regia({ loadedId: null }) });
    expect(handlers.pause).toBeNull();
  });
});
