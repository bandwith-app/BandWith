// While a song plays, Next and Previous are held, so nobody changes song by mistake; with nothing
// playing a tap is enough, as ever. A screen reader, the keyboard and a pedal need no holding.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/services/countsIn', () => ({ getCountsIn: vi.fn(async () => 'app'), setCountsIn: vi.fn(async () => ({ error: null })) }));

const native = vi.hoisted(() => ({ android: false }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, getPlatform: () => (native.android ? 'android' : 'web'), isNativePlatform: () => native.android, isPluginAvailable: () => false } };
});

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountsIn } from '../StageCountIn';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __resetCountsIn();
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', bpm: 120, lyrics: 'one' },
  { id: 'r2', songId: 's2', title: 'Brooklyn Nights', bpm: 99, lyrics: 'two' },
  { id: 'r3', songId: 's3', title: 'Jersey Rain', bpm: 90, lyrics: 'three' },
];
const click = (songId: string) => ({ state: { seq: 1, from: 'me', on: true, bpm: 99, beats: 4, bars: null, startAt: 0, songId }, mine: true, offset: 0, setOn: vi.fn() });
function live(over: Partial<StageLiveControls> = {}): StageLiveControls {
  return {
    v2: true, index: 1, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
    isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(),
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn: { state: null, mine: false, offset: 0, set: vi.fn() },
    playhead: { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' },
    ...over,
  };
}
const playing = (over: Partial<StageLiveControls> = {}) => live({ click: click('r2'), ...over });
const stage = (l: StageLiveControls) => render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={l} onClose={() => {}} />);
const next = () => screen.getByRole('button', { name: 'Next song' });
const prev = () => screen.getByRole('button', { name: 'Previous song' });
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** A finger, down for `ms`, then up: the browser gives a click too. */
const press = (el: HTMLElement, ms: number) => {
  fireEvent.pointerDown(el, { pointerId: 1 });
  wait(ms);
  fireEvent.pointerUp(el, { pointerId: 1 });
  fireEvent.click(el, { detail: 1 });
};

describe.each([['with Live v2’s bar', true], ['with the older footer', false]])('%s', (_bar, v2) => {
  it('nothing playing: a tap, as ever', () => {
    const l = live({ v2 });
    stage(l);
    press(next(), 40);
    expect(l.go).toHaveBeenCalledWith(1);
    expect(screen.queryByText('Hold to change song')).toBeNull();
  });

  it('a song playing: a tap only says how; held half a second, it goes, once', () => {
    const l = playing({ v2 });
    stage(l);
    press(next(), 100);
    expect(l.go).not.toHaveBeenCalled();
    expect(screen.getByText('Hold to change song')).toBeTruthy();
    wait(2500);
    expect(screen.queryByText('Hold to change song')).toBeNull();
    press(next(), 520);
    expect(l.go).toHaveBeenCalledTimes(1);
    expect(l.go).toHaveBeenCalledWith(1);
    wait(1000);
    press(prev(), 520);
    expect(l.go).toHaveBeenCalledTimes(2);
  });
});

it('the song stops being the playing one as soon as it changes: the lift after the hold changes nothing more', () => {
  const l = playing();
  const view = stage(l);
  const button = next();
  fireEvent.pointerDown(button, { pointerId: 1 });
  wait(520);
  expect(l.go).toHaveBeenCalledTimes(1);
  view.rerender(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={{ ...l, index: 2 }} onClose={() => {}} />);
  fireEvent.pointerUp(next(), { pointerId: 1 });
  fireEvent.click(next(), { detail: 1 });
  expect(l.go).toHaveBeenCalledTimes(1);
});

it('the song moves on by itself under a finger: that hold is over', () => {
  const l = playing();
  const view = stage(l);
  fireEvent.pointerDown(prev(), { pointerId: 1 });
  wait(300);
  view.rerender(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={{ ...l, index: 2, click: click('r3') }} onClose={() => {}} />);
  wait(600);
  expect(l.go).not.toHaveBeenCalled();
});

it('a screen reader (a click with no press), the keyboard and a pedal need no holding', () => {
  const l = playing();
  stage(l);
  fireEvent.click(next(), { detail: 0 });
  expect(l.go).toHaveBeenCalledTimes(1);
  wait(1000);
  // (The keyboard's own click follows its key: nothing holds it back.)
  expect(fireEvent.keyDown(next(), { key: 'Enter' })).toBe(true);
  fireEvent.click(next(), { detail: 0 });
  expect(l.go).toHaveBeenCalledTimes(2);
  // A pedal moves the band from a song that runs only when held.
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  fireEvent.keyUp(window, { key: 'ArrowRight' });
  wait(1000);
  expect(l.go).toHaveBeenCalledTimes(2);
});

it('a pedal in the last section: one press changes nothing while the song runs; held, by its repeat or 700 ms down, once', () => {
  const l = playing();
  stage(l);
  const press = (key: string, repeat = false) => fireEvent.keyDown(window, { key, repeat });
  const release = (key: string) => fireEvent.keyUp(window, { key });
  press('PageDown');
  release('PageDown');
  wait(1000);
  expect(l.go).not.toHaveBeenCalled();
  press('PageDown');
  wait(690);
  expect(l.go).not.toHaveBeenCalled();
  wait(20);
  expect(l.go).toHaveBeenCalledTimes(1);
  // Still down: nothing more, however long the pedal repeats.
  press('PageDown', true);
  press('PageDown', true);
  wait(2000);
  expect(l.go).toHaveBeenCalledTimes(1);
  release('PageDown');
});

it('a pedal pressed short in the last section says what the finger on Next is told', () => {
  stage(playing());
  expect(screen.queryByText('Hold to change song')).toBeNull();
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  fireEvent.keyUp(window, { key: 'ArrowRight' });
  expect(screen.getByText('Hold to change song')).toBeTruthy();
});

/** An event of a pointer, with what the browser says of it. */
const pointer = (el: HTMLElement, shape: Record<string, unknown>) => {
  for (const kind of ['pointerDown', 'pointerUp'] as const) {
    const e = createEvent[kind](el, { pointerId: 1 });
    for (const [k, v] of Object.entries({ detail: 0, ...shape })) Object.defineProperty(e, k, { value: v });
    fireEvent(el, e);
  }
  fireEvent.click(el, { detail: 1 });
};
const weak = { width: 1, height: 1, pressure: 0, pointerType: 'mouse' };

describe('who presses is told apart, and in doubt it is a real tap', () => {
  afterEach(() => void (native.android = false));

  it('a real mouse click the browser says no pressure for (Safari): nothing changes, nothing stops', () => {
    const l = playing({ playhead: { state: { seq: 1, from: 'me', songId: 'r2', on: true, bpm: 99, speed: 1, bar: 0, hold: null, startAt: performance.timeOrigin + performance.now() }, mine: true, offset: 0, set: vi.fn(), clientId: 'me' } });
    stage(l);
    pointer(next(), weak);
    pointer(screen.getByRole('button', { name: /^Stop/ }), weak);
    expect(l.go).not.toHaveBeenCalled();
    expect(l.playhead!.set).not.toHaveBeenCalled();
  });

  it.each(['touch', 'mouse', 'pen'])('a %s press that says no size is a press like any other', (pointerType) => {
    const l = playing();
    stage(l);
    pointer(next(), { width: 0, height: 0, pressure: 0, pointerType });
    expect(l.go).not.toHaveBeenCalled();
  });

  it('a screen reader that presses with a pointer of no kind and no size changes song', () => {
    const l = playing();
    stage(l);
    pointer(next(), { width: 0, height: 0, pressure: 0, pointerType: '' });
    expect(l.go).toHaveBeenCalledTimes(1);
  });

  it('TalkBack in the Android app, a “mouse” with no pressure, changes song', () => {
    native.android = true;
    const l = playing();
    stage(l);
    pointer(next(), weak);
    expect(l.go).toHaveBeenCalledTimes(1);
  });
});

it.each([['Live v2’s bar', true], ['the older footer', false]])('the words over the bar are words only: a tap aimed there changes nothing (%s)', (_bar, v2) => {
  const l = playing({ v2 });
  stage(l);
  press(prev(), 80);
  fireEvent.click(screen.getByText('Hold to change song'), { detail: 1 });
  expect(l.go).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: /^Hold to change song/ })).toBeNull();
});

it.each([
  ['the leader', {}],
  ['a member', { isLeader: false, canReorder: false, following: true }],
])('who can’t hold has the setlist: told so, and %s picks a song there with one tap while it plays', (_who, over) => {
  const l = playing({ ...over, click: { ...click('r2'), mine: !('isLeader' in over) } });
  stage(l);
  const about = document.getElementById(next().getAttribute('aria-describedby')!);
  expect(about?.textContent).toBe('While a song plays, hold to change song, or pick it in the setlist.');
  fireEvent.click(screen.getByRole('button', { name: /Open the setlist$/ }), { detail: 1 });
  fireEvent.click(screen.getAllByText('Jersey Rain')[0].closest('button')!, { detail: 1 });
  // (For a member the same call is a look of their own: useStageLive.)
  expect(l.select).toHaveBeenCalledWith(2);
  expect(l.go).not.toHaveBeenCalled();
});

it('a member’s own beat light holds nothing: the band plays nothing', () => {
  const l = playing({ isLeader: false, canReorder: false });
  stage(l);
  press(next(), 40);
  expect(screen.queryByText('Hold to change song')).toBeNull();
});
