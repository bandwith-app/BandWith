// The room the menus take, measured (run 7: "ResizeObserver loop completed with undelivered notifications").
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useHeadRoom, useMenuRoom } from '../useMenuRoom';

const seen = new Map<Element, () => void>();
const heights = new Map<string, number>();
const RO = globalThis.ResizeObserver;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe = (el: Element) => void seen.set(el, this.cb);
    unobserve = () => {};
    disconnect = () => seen.clear();
  } as never;
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return heights.get(this.dataset.menu ?? this.tagName) ?? 0;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  globalThis.ResizeObserver = RO;
  seen.clear();
});

const Page: React.FC = () => {
  const root = React.useRef<HTMLDivElement | null>(null);
  const body = React.useRef<HTMLDivElement | null>(null);
  const room = useMenuRoom(root, body, true, false);
  useHeadRoom(root, true);
  return (
    <div ref={root} data-testid="root">
      <div data-menu="top"><header /></div>
      <div ref={body}><div ref={room} data-testid="room" /></div>
      <div data-menu="bottom" />
    </div>
  );
};

describe('the room of the menus', () => {
  it('a menu that grows moves the page on the next frame, never inside the observer that saw it', () => {
    heights.set('HEADER', 60).set('bottom', 100);
    const { getByTestId } = render(<Page />);
    const read = () => [getByTestId('root').style.getPropertyValue('--head-h'), getByTestId('room').style.height];
    // Before anything is painted.
    expect(read()).toEqual(['60px', '112px']);
    heights.set('HEADER', 104).set('bottom', 140);
    act(() => seen.forEach((told) => told()));
    expect(read()).toEqual(['60px', '112px']);
    act(() => void vi.advanceTimersToNextFrame());
    expect(read()).toEqual(['104px', '152px']);
  });
  it('the room of the two buttons under the page is under the menu too: only the rest is added', () => {
    heights.set('HEADER', 60).set('bottom', 150);
    // The page ends 90 px before the bottom.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { bottom: this.dataset.testid === 'root' ? 844 : 754 } as DOMRect;
    });
    const { getByTestId } = render(<Page />);
    expect(getByTestId('room').style.height).toBe('72px');
  });
});
