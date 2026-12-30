// While a song plays, Next and Previous are held, so nobody changes song by mistake; with nothing
// playing a tap is enough, as ever. A screen reader, the keyboard and a pedal need no holding.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/services/countsIn', () => ({ getCountsIn: vi.fn(async () => 'app'), setCountsIn: vi.fn(async () => ({ error: null })) }));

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
    wait(4500);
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
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  expect(l.go).toHaveBeenCalledTimes(3);
});

/** A screen reader or a switch pressing as a pointer: no size (iOS), or a "mouse" with no pressure (Android). */
it.each([
  ['with no size', { width: 0, height: 0 }],
  ['as a mouse with no pressure', { width: 1, height: 1, pressure: 0, pointerType: 'mouse' }],
])('a screen reader that presses %s changes song', (_how, shape) => {
  const l = playing();
  stage(l);
  const button = next();
  for (const kind of ['pointerDown', 'pointerUp'] as const) {
    const e = createEvent[kind](button, { pointerId: 1 });
    for (const [k, v] of Object.entries(shape)) Object.defineProperty(e, k, { value: v });
    Object.defineProperty(e, 'detail', { value: 0 });
    fireEvent(button, e);
  }
  fireEvent.click(button, { detail: 1 });
  expect(l.go).toHaveBeenCalledTimes(1);
});

it.each([['Live v2’s bar', true], ['the older footer', false]])('a press that can’t be told from a tap: the words are a button that changes song with one tap (%s)', (_bar, v2) => {
  const l = playing({ v2 });
  stage(l);
  press(prev(), 80);
  const words = screen.getByRole('button', { name: 'Hold to change song · Previous song' });
  fireEvent.click(words, { detail: 1 });
  expect(l.go).toHaveBeenCalledTimes(1);
  expect(l.go).toHaveBeenCalledWith(-1);
  expect(screen.queryByText('Hold to change song')).toBeNull();
});

it('a member’s own beat light holds nothing: the band plays nothing', () => {
  const l = playing({ isLeader: false, canReorder: false });
  stage(l);
  press(next(), 40);
  expect(screen.queryByText('Hold to change song')).toBeNull();
});
