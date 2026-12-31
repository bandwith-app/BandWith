import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { RegiaTransport, type RegiaSync } from '../StageRegiaTransport';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/**
 * The band paused from the stage manager's bar: the file fades out for a moment, still "playing", and Stop stood beside From the top
 * until it was quiet; then it went, and Resume and From the top moved under the finger.
 */
const song = { id: 'r1', songId: 's1', title: 'Harbor Lights', key: 'A', duration: '4:10' };
const regia = (over: Partial<StageRegia>) => ({ status: 'playing', loadedId: 'r1', positionMs: 9000, durationMs: 60_000, nextIndex: null, toggle: vi.fn(), play: vi.fn(), stop: vi.fn(), ...over }) as unknown as StageRegia;
const paused: RegiaSync = { play: () => true, songId: null, paused: { songId: 'r1', place: 'Verse 1', resume: vi.fn() } } as RegiaSync;
const playing: RegiaSync = { play: () => true, songId: 'r1', stop: vi.fn(), pause: vi.fn() } as RegiaSync;
const bar = (r: StageRegia, sync: RegiaSync) => <RegiaTransport regia={r} songs={[song]} index={0} sync={sync} canPrev={false} canNext={false} onPrev={vi.fn()} onNext={vi.fn()} accent="#D4FB46" />;
const stop = () => screen.getByRole('button', { name: /^Stop/, hidden: true });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the stage manager's Stop, the band paused", () => {
  it('is off from the press on: not while the file fades, nor once it is quiet', () => {
    const { rerender } = render(bar(regia({}), playing));
    expect(stop()).toBeEnabled();
    rerender(bar(regia({}), paused));
    expect(stop()).toBeDisabled();
    act(() => void vi.advanceTimersByTime(600));
    expect(stop()).toBeDisabled();
    rerender(bar(regia({ status: 'ready', positionMs: 0 }), paused));
    act(() => void vi.advanceTimersByTime(2000));
    expect(stop()).toBeDisabled();
    rerender(bar(regia({ status: 'paused' }), paused));
    expect(stop()).toBeDisabled();
  });

  it('answers to a file started by itself since, and ends the count of Resume', () => {
    const { rerender } = render(bar(regia({ status: 'ready', positionMs: 0 }), paused));
    act(() => void vi.advanceTimersByTime(1000));
    rerender(bar(regia({}), paused));
    expect(stop()).toBeEnabled();
    rerender(bar(regia({ status: 'ready', positionMs: 0 }), { ...paused, counting: true, stop: vi.fn() }));
    expect(stop()).toBeEnabled();
  });
});
