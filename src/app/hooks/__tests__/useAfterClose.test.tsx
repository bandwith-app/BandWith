/**
 * 183: Pricing opened from the balance sheet hands back when it closes, once.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAfterClose } from '../useAfterClose';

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
