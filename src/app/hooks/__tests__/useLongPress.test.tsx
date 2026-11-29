import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { useLongPress } from '../useLongPress';

/** Part U · U1.6: hold a chat message to reply (the swipe stays). */
afterEach(cleanup);
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const Bubble = ({ onLong, enabled = true }: { onLong: () => void; enabled?: boolean }) => {
  const press = useLongPress(onLong, { enabled });
  return <div data-testid="b" {...press}>Hi</div>;
};

describe('useLongPress', () => {
  it('fires once after the hold', () => {
    const onLong = vi.fn();
    const { getByTestId } = render(<Bubble onLong={onLong} />);
    fireEvent.pointerDown(getByTestId('b'), { clientX: 10, clientY: 10, pointerType: 'touch' });
    vi.advanceTimersByTime(300);
    expect(onLong).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(onLong).toHaveBeenCalledTimes(1);
  });

  it('a short tap, a scroll or a swipe never fires it', () => {
    const onLong = vi.fn();
    const { getByTestId } = render(<Bubble onLong={onLong} />);
    const b = getByTestId('b');
    fireEvent.pointerDown(b, { clientX: 10, clientY: 10, pointerType: 'touch' });
    fireEvent.pointerUp(b);
    vi.advanceTimersByTime(1000);
    fireEvent.pointerDown(b, { clientX: 10, clientY: 10, pointerType: 'touch' });
    fireEvent.pointerMove(b, { clientX: 10, clientY: 40, pointerType: 'touch' });
    vi.advanceTimersByTime(1000);
    fireEvent.pointerDown(b, { clientX: 10, clientY: 10, pointerType: 'touch' });
    fireEvent.pointerCancel(b);
    vi.advanceTimersByTime(1000);
    expect(onLong).not.toHaveBeenCalled();
  });

  it('the system long press (context menu) is the same gesture, and its menu is held back', () => {
    const onLong = vi.fn();
    const { getByTestId } = render(<Bubble onLong={onLong} />);
    const ev = fireEvent.contextMenu(getByTestId('b'));
    expect(ev).toBe(false); // default prevented
    expect(onLong).toHaveBeenCalledTimes(1);
  });

  it('off: no handlers at all', () => {
    const onLong = vi.fn();
    const { getByTestId } = render(<Bubble onLong={onLong} enabled={false} />);
    fireEvent.pointerDown(getByTestId('b'), { clientX: 10, clientY: 10 });
    vi.advanceTimersByTime(1000);
    expect(fireEvent.contextMenu(getByTestId('b'))).toBe(true);
    expect(onLong).not.toHaveBeenCalled();
  });
});
