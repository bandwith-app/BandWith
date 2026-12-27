import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { UNDO_MS, useRegiaMediaKeys } from '../useRegiaMediaKeys';
import type { StageRegia } from '../useStageRegia';

// The lock screen, a headset, the computer's keys. A car or a speaker sends a play when it connects, a cable pulled
// out may send a pause: neither is a person.
const handlers: Record<string, (() => void) | null> = {};
Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { setActionHandler: (a: string, h: (() => void) | null) => (handlers[a] = h) } });

const MIXER = 'usb Mixer';
let output: string | null = MIXER;
let steady = true;
const calls = { toggle: vi.fn(), pause: vi.fn(), goSilent: vi.fn() };
const regia = (over: Partial<StageRegia> = {}) =>
  ({ on: true, loadedId: 'r1', status: 'playing', silenced: false, lookAtOutput: async () => ({ steady, output }), ...calls, ...over }) as unknown as StageRegia;
type Band = { paused?: boolean; press: () => void };
const setup = (r: StageRegia | null, b?: Band) => renderHook(({ r, b }: { r: StageRegia | null; b?: Band }) => useRegiaMediaKeys(r, b), { initialProps: { r, b } });
const press = async (key: 'play' | 'pause') => {
  await act(async () => {
    handlers[key]?.();
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
};
beforeEach(() => {
  Object.keys(handlers).forEach((k) => delete handlers[k]);
  Object.values(calls).forEach((c) => c.mockClear());
  output = MIXER;
  steady = true;
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('pause and play from outside the app', () => {
  it('a person’s pause pauses, and play undoes it', async () => {
    const hook = setup(regia());
    await press('pause');
    expect(calls.pause).toHaveBeenCalledTimes(1);
    hook.rerender({ r: regia({ status: 'paused' }), b: undefined });
    await press('play');
    expect(calls.toggle).toHaveBeenCalledTimes(1);
    // Once.
    await press('play');
    expect(calls.toggle).toHaveBeenCalledTimes(1);
  });

  it('rehearsals: the band pauses and resumes with it, never the file alone', async () => {
    const band = { press: vi.fn() };
    const hook = setup(regia(), band);
    await press('pause');
    expect(band.press).toHaveBeenCalledTimes(1);
    hook.rerender({ r: regia({ status: 'paused' }), b: { ...band, paused: true } });
    await press('pause');
    expect(band.press).toHaveBeenCalledTimes(1);
    await press('play');
    expect(band.press).toHaveBeenCalledTimes(2);
    expect(calls.pause).not.toHaveBeenCalled();
    expect(calls.toggle).not.toHaveBeenCalled();
  });

  it('a pause that comes with the cable: this device goes silent, the band goes on', async () => {
    const band = { press: vi.fn() };
    const hook = setup(regia(), band);
    steady = false;
    await press('pause');
    expect(calls.goSilent).toHaveBeenCalledTimes(1);
    expect(band.press).not.toHaveBeenCalled();
    expect(calls.pause).not.toHaveBeenCalled();
    // …and a play after it (the cable back, a speaker) starts nothing.
    steady = true;
    hook.rerender({ r: regia({ silenced: true } as Partial<StageRegia>), b: band });
    await press('play');
    expect(calls.toggle).not.toHaveBeenCalled();
    expect(band.press).not.toHaveBeenCalled();
  });

  it.each([
    ['paused in the app', { status: 'paused' }, undefined],
    ['the band paused in the app', { status: 'paused' }, { paused: true, press: calls.toggle }],
    ['silent', { silenced: true }, undefined],
    ['ready, never played', { status: 'ready' }, undefined],
  ] as const)('a car connects (%s): its play starts nothing', async (_, over, band) => {
    setup(regia(over as Partial<StageRegia>), band);
    await press('play');
    expect(calls.toggle).not.toHaveBeenCalled();
  });

  const later: [string, () => void, Partial<StageRegia>][] = [
    ['another output', () => { output = 'bluetooth Car'; }, {}],
    ['the output changing', () => { steady = false; }, {}],
    ['an output nobody knows', () => { output = null; }, {}],
    ['another song', () => {}, { loadedId: 'r2' }],
    ['too long ago', () => { vi.advanceTimersByTime(UNDO_MS + 1); }, {}],
  ];
  it.each(later)('paused from outside, then play with %s: nothing', async (_, then, over) => {
    const hook = setup(regia());
    await press('pause');
    hook.rerender({ r: regia({ status: 'paused', ...over }), b: undefined });
    then();
    await press('play');
    expect(calls.toggle).not.toHaveBeenCalled();
  });

  it('an output never known: the pause works, a play from outside doesn’t', async () => {
    output = null;
    const hook = setup(regia());
    await press('pause');
    expect(calls.pause).toHaveBeenCalledTimes(1);
    hook.rerender({ r: regia({ status: 'paused' }), b: undefined });
    await press('play');
    expect(calls.toggle).not.toHaveBeenCalled();
  });

  it('paused from outside, played and paused again in the app: that pause isn’t from outside', async () => {
    const hook = setup(regia());
    await press('pause');
    for (const status of ['paused', 'playing', 'paused'] as const) hook.rerender({ r: regia({ status }), b: undefined });
    await press('play');
    expect(calls.toggle).not.toHaveBeenCalled();
  });

  it('not the stage manager, or nothing loaded: the keys are left alone', () => {
    const hook = setup(regia({ on: false }));
    expect(handlers).toEqual({});
    hook.rerender({ r: regia(), b: undefined });
    expect(handlers.pause).toBeTypeOf('function');
    hook.rerender({ r: regia({ loadedId: null }), b: undefined });
    expect(handlers.pause).toBeNull();
  });
});
