import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render } from '@testing-library/react';
import { useSwipe } from '../useSwipe';

vi.mock('@/lib/haptics', () => ({ haptic: { selection: vi.fn() } }));
afterEach(cleanup);

const go = vi.fn();
const Page: React.FC<{ next: boolean }> = ({ next }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const swipe = useSwipe(ref, { on: true, prev: true, next, go });
  return <div ref={ref} data-testid="page" {...swipe.props} />;
};

const drag = (el: Element, from: number, to: number) => {
  Object.assign(el, { setPointerCapture: () => {} });
  const at = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number) => {
    const e = createEvent[type](el);
    Object.entries({ clientX: x, clientY: 300, pointerId: 1, isPrimary: true, button: 0 }).forEach(([k, v]) => Object.defineProperty(e, k, { value: v }));
    fireEvent(el, e);
  };
  at('pointerDown', from);
  at('pointerMove', to);
  at('pointerUp', to);
};

describe('swipe between songs', () => {
  it('goes to the next or the previous song', () => {
    go.mockClear();
    const page = render(<Page next />).getByTestId('page');
    drag(page, 300, 150);
    drag(page, 100, 260);
    expect(go.mock.calls).toEqual([[1], [-1]]);
  });
  it('stays at the end of the setlist, and leaves the screen edge to Back', () => {
    go.mockClear();
    const page = render(<Page next={false} />).getByTestId('page');
    drag(page, 300, 150);
    drag(page, 5, 200);
    expect(go).not.toHaveBeenCalled();
  });
});
