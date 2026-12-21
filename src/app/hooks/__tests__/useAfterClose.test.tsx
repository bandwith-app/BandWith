/**
 * 183: Pricing opened from the balance sheet hands back when it closes, once.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAfterClose, useWayBack } from '../useAfterClose';

describe('useAfterClose (183)', () => {
  it('runs the callback once when the screen closes', () => {
    const back = vi.fn();
    const { result, rerender } = renderHook(({ open }) => useAfterClose(open), { initialProps: { open: false } });
    result.current.later(back);
    rerender({ open: true });
    expect(back).not.toHaveBeenCalled();
    rerender({ open: false });
    expect(back).toHaveBeenCalledTimes(1);
    rerender({ open: true });
    rerender({ open: false });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('ignores what is not a callback (a click event) and can be cancelled', () => {
    const back = vi.fn();
    const { result, rerender } = renderHook(({ open }) => useAfterClose(open), { initialProps: { open: false } });
    result.current.later({ type: 'click' });
    rerender({ open: true });
    rerender({ open: false });
    result.current.later(back);
    rerender({ open: true });
    result.current.cancel();
    rerender({ open: false });
    expect(back).not.toHaveBeenCalled();
  });
});

describe('useWayBack (183, a gig from a notification over Pricing)', () => {
  it('reaches the copy of the page on screen, not the one that asked and is gone', () => {
    const first = vi.fn();
    const second = vi.fn();
    const asked = renderHook(() => useWayBack('balance:event:e1', first));
    const back = asked.result.current;
    asked.unmount();
    renderHook(() => useWayBack('balance:event:e1', second));
    back();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('an old copy leaving late (its exit) does not take the new one’s name', () => {
    const second = vi.fn();
    const old = renderHook(() => useWayBack('balance:event:e1', vi.fn()));
    const back = renderHook(() => useWayBack('balance:event:e1', second)).result.current;
    old.unmount();
    back();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('another page’s, or none on screen: nothing', () => {
    const other = vi.fn();
    renderHook(() => useWayBack('balance:event:e2', other));
    const asked = renderHook(() => useWayBack('balance:event:e1', vi.fn()));
    const back = asked.result.current;
    asked.unmount();
    expect(() => back()).not.toThrow();
    expect(other).not.toHaveBeenCalled();
  });
});
