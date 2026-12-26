/** YouTube on the song page: what is asked while it loads is not lost, and Live, or a count in it, stops it. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stopMusicForGood } from '@/lib/musicPlace';
import { useOutsidePlayer } from '../useOutsidePlayer';

const LINK = 'https://youtu.be/dQw4w9WgXcQ';
const ORIGIN = 'https://www.youtube-nocookie.com';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The hook with its frame on the page; `says`: a message from the player; `asked`: what it was told to do. */
function player() {
  const { result, unmount } = renderHook(() => useOutsidePlayer('youtube', LINK));
  const post = vi.fn();
  const win = { postMessage: post };
  (result.current.frame as { current: unknown }).current = { contentWindow: win };
  const says = (info: object) =>
    act(() => {
      const e = new Event('message');
      Object.assign(e, {});
      Object.defineProperties(e, { origin: { value: ORIGIN }, source: { value: win }, data: { value: JSON.stringify(info) } });
      window.dispatchEvent(e);
    });
  const asked = () => post.mock.calls.map(([m]) => JSON.parse(String(m)) as { func?: string }).flatMap((m) => (m.func ? [m.func] : []));
  const state = (n: number) => says({ event: 'onStateChange', info: n });
  return { result, unmount, says, asked, state, forget: () => post.mockClear() };
}

it('Pause pressed before it has loaded: told at its first word, and it never starts', () => {
  const p = player();
  act(() => p.result.current.play());
  expect(p.result.current.src).toContain('autoplay=1');
  act(() => p.result.current.pause());
  p.forget(); // Nobody was there to hear that one.
  p.says({ event: 'initialDelivery', info: {} });
  expect(p.asked()).toEqual(['pauseVideo']);
  // It starts by itself all the same (its address says so): stopped at once, and never shown as playing.
  p.state(3);
  p.state(1);
  expect(p.asked().filter((x) => x === 'pauseVideo').length).toBeGreaterThan(1);
  expect(p.asked()).not.toContain('playVideo');
  expect(p.result.current.playing).toBe(false);
  // Paused as asked; then its own Play button is the listener's.
  p.state(2);
  p.forget();
  p.state(1);
  expect(p.asked()).toEqual([]);
  expect(p.result.current.playing).toBe(true);
});

it('Play again before it has loaded: it plays', () => {
  const p = player();
  act(() => p.result.current.play());
  act(() => p.result.current.pause());
  act(() => p.result.current.play());
  p.forget();
  p.says({ event: 'initialDelivery', info: {} });
  p.state(1);
  expect(p.asked()).toEqual(['playVideo']);
  expect(p.result.current.playing).toBe(true);
});

it('Live opens beside it: it stops, also while it is still loading', () => {
  const p = player();
  act(() => p.result.current.play());
  p.says({ event: 'initialDelivery', info: {} });
  p.state(1);
  p.forget();
  act(() => stopMusicForGood());
  expect(p.asked()).toEqual(['pauseVideo']);

  const late = player();
  act(() => late.result.current.play());
  act(() => void vi.advanceTimersByTime(5000)); // No word from it: its own Play is offered, and it may still start.
  act(() => stopMusicForGood());
  late.forget();
  late.says({ event: 'initialDelivery', info: {} });
  late.state(1);
  expect(late.asked()).toContain('pauseVideo');
  expect(late.result.current.playing).toBe(false);
});
