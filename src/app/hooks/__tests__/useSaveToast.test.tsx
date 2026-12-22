import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), delete: vi.fn() } }));

import { useSaveToast } from '../useSaveToast';

/**
 * A toast set just as the last one's time runs out stays on screen. The last
 * one's timer used to clear whatever was showing: when it fired after the new
 * toast was set but before its effect replaced the timer, the new toast went
 * away at once (CI on #432: "Quote confirmed as Gig!" 5 s after "Back to a
 * quote" never showed).
 */
describe('useSaveToast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('goes away by itself after its time', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Saved', type: 'success' }));
    act(() => vi.advanceTimersByTime(4999));
    expect(result.current[0]?.message).toBe('Saved');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current[0]).toBeNull();
  });

  it('a toast set as the last one times out stays', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Back to a quote', type: 'info' }));
    act(() => vi.advanceTimersByTime(4999));
    // The new toast and the old timer in the same turn, before effects run.
    act(() => {
      result.current[1]({ message: 'Quote confirmed as Gig!', type: 'success', duration: 8000 });
      vi.advanceTimersByTime(1);
    });
    expect(result.current[0]?.message).toBe('Quote confirmed as Gig!');
    act(() => vi.advanceTimersByTime(7999));
    expect(result.current[0]?.message).toBe('Quote confirmed as Gig!');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current[0]).toBeNull();
  });

  // Dec 20 feedback 271: a refused save's message was gone after 5 s.
  it('271: an error stays until it is closed or replaced', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Not saved.', type: 'error' }));
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current[0]?.message).toBe('Not saved.');
    act(() => result.current[1]({ message: 'Saved', type: 'success' }));
    expect(result.current[0]?.message).toBe('Saved');
  });

  it('an error that gives its own time still goes after it', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Offline', type: 'error', duration: 6000 }));
    act(() => vi.advanceTimersByTime(6000));
    expect(result.current[0]).toBeNull();
  });
});
