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

  // iPad, Dec 23: iOS selected text of the sheet the hold had just opened, and
  // put its own bar over Report.
  describe('while the finger is down, nothing on the page can be selected', () => {
    const holding = () => document.documentElement.classList.contains('bw-holding');
    const down = (b: HTMLElement) => fireEvent.pointerDown(b, { clientX: 10, clientY: 10, pointerType: 'touch' });
    const open = () => {
      const r = render(<Bubble onLong={() => {}} />);
      const b = r.getByTestId('b');
      expect(holding()).toBe(false);
      down(b);
      expect(holding()).toBe(true);
      return { ...r, b };
    };
    const offJustAfter = () => {
      vi.advanceTimersByTime(390);
      expect(holding()).toBe(true);
      vi.advanceTimersByTime(20);
      expect(holding()).toBe(false);
    };
    afterEach(() => { fireEvent.blur(window); });

    it('the hold fires and the sheet is open: still on, until just after the lift', () => {
      const { b } = open();
      vi.advanceTimersByTime(3000);
      fireEvent.pointerMove(b, { clientX: 10, clientY: 60, pointerType: 'touch' });
      expect(holding()).toBe(true);
      fireEvent.pointerUp(b);
      offJustAfter();
    });
    it('the system’s long press comes first (Android): still on until the lift', () => {
      const { b } = open();
      fireEvent.contextMenu(b);
      vi.advanceTimersByTime(1000);
      expect(holding()).toBe(true);
      fireEvent.pointerUp(b);
      offJustAfter();
    });
    it('another finger or a palm lifts: still on', () => {
      const r = render(<Bubble onLong={() => {}} />);
      const at = (type: string, pointerId: number) => Object.assign(new Event(type, { bubbles: true }), { pointerId, pointerType: 'touch', clientX: 10, clientY: 10, button: 0 });
      fireEvent(r.getByTestId('b'), at('pointerdown', 1));
      fireEvent(document.body, at('pointerup', 2));
      vi.advanceTimersByTime(1000);
      expect(holding()).toBe(true);
      fireEvent(document.body, at('pointerup', 1));
      offJustAfter();
    });
    it('a tap, or a touch taken by the system', () => {
      const { b } = open();
      fireEvent.pointerUp(b);
      offJustAfter();
      down(b);
      fireEvent.pointerCancel(b);
      offJustAfter();
    });
    it('the finger moves off, to scroll or swipe: at once', () => {
      const { b } = open();
      fireEvent.pointerMove(b, { clientX: 10, clientY: 12, pointerType: 'touch' });
      expect(holding()).toBe(true);
      fireEvent.pointerMove(b, { clientX: 10, clientY: 40, pointerType: 'touch' });
      expect(holding()).toBe(false);
    });
    it('the message goes away under the finger: just after', () => {
      open().unmount();
      offJustAfter();
    });
    it('the app loses the focus or goes to the background: at once', () => {
      const { b } = open();
      fireEvent.blur(window);
      expect(holding()).toBe(false);
      down(b);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(holding()).toBe(false);
    });
    it('a lift nobody told us of: never for good', () => {
      open();
      vi.advanceTimersByTime(10_001);
      expect(holding()).toBe(false);
    });
    it('held again right after a lift: the first lift’s timer doesn’t end the second hold', () => {
      const { b } = open();
      fireEvent.pointerUp(b);
      vi.advanceTimersByTime(300);
      down(b);
      vi.advanceTimersByTime(1000);
      expect(holding()).toBe(true);
      fireEvent.pointerUp(b);
      offJustAfter();
    });
    it('a mouse, or the hold off: the page stays as it is', () => {
      const { getByTestId, rerender } = render(<Bubble onLong={() => {}} />);
      fireEvent.pointerDown(getByTestId('b'), { clientX: 10, clientY: 10, pointerType: 'mouse' });
      expect(holding()).toBe(false);
      rerender(<Bubble onLong={() => {}} enabled={false} />);
      down(getByTestId('b'));
      expect(holding()).toBe(false);
    });
  });
});
