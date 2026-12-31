import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { canStop, RegiaTransport, stopsAll, type RegiaSync } from '../StageRegiaTransport';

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

describe("the stage manager's From the top, the band paused", () => {
  it('counts in the whole band, whatever the file was left at: not the file alone, the band still paused (walk 14)', () => {
    for (const left of [{ status: 'paused' }, { status: 'ready', positionMs: 3900 }, { status: 'ready', positionMs: 0 }] as Partial<StageRegia>[]) {
      const play = vi.fn(() => true);
      const r = regia(left);
      render(bar(r, { ...paused, play }));
      act(() => void vi.advanceTimersByTime(1000));
      fireEvent.click(screen.getByRole('button', { name: /From the top/ }));
      expect(play).toHaveBeenCalledWith(0);
      expect(r.toggle).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('Options has no "Stop the song for everyone" for a band that is paused already', () => {
    expect(canStop(regia({ status: 'paused' }), paused, false)).toBe(false);
    // A file sounding here alone: ended here, and it says so.
    expect(canStop(regia({}), paused, false)).toBe(true);
    expect(stopsAll({ ...paused, stop: vi.fn() })).toBe(false);
    expect(stopsAll(playing)).toBe(true);
  });
});

it('the leader paused the band, this device only runs the tracks: the bar says so (walk 14b)', () => {
  const { rerender } = render(bar(regia({ status: 'ready', positionMs: 0 }), { ...paused, paused: undefined, bandPaused: true }));
  expect(document.querySelector('[data-state="play"]')).toHaveTextContent('Paused');
  rerender(bar(regia({ status: 'ready', positionMs: 0 }), { ...paused, paused: undefined }));
  expect(document.querySelector('[data-state="play"]')).not.toHaveTextContent('Paused');
});

it('no signal: "Only here" also when the song is over, and when Play goes on to the next one (eighth review)', () => {
  const next = { id: 'r2', songId: 's2', title: 'Low Tide', key: 'D', duration: '3:20' };
  const at = (r: StageRegia, sync: RegiaSync, over: boolean) => (
    <RegiaTransport reach="none" regia={r} songs={[song, next]} index={0} sync={sync} over={over} canPrev={false} canNext onPrev={vi.fn()} onNext={vi.fn()} accent="#D4FB46" />
  );
  const play = () => document.querySelector('[data-state="play"]')!;
  const { rerender } = render(at(regia({ status: 'ended', nextIndex: 1 }), { ...playing, songId: null }, false));
  expect(play()).toHaveTextContent('Only here · Next: Low Tide');
  expect(play()).not.toHaveTextContent('Play in sync');
  rerender(at(regia({ status: 'ready', positionMs: 0 }), { ...playing, songId: null }, true));
  expect(play()).toHaveTextContent('Only here');
  expect(play()).not.toHaveTextContent('Play in sync');
  rerender(at(regia({ status: 'ready', positionMs: 0 }), playing, true));
  expect(play()).toHaveTextContent('From the top');
  expect(play()).toHaveTextContent('Only here');
});
