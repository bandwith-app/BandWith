/**
 * 12-20 case 20: with unsaved changes, a menu tap asks first, and the item
 * lit stays where it was until the answer (Keep editing: nothing changes).
 */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { registerUnsavedGuard } from '@/lib/unsavedGuard';
import { useNavStore } from '../useNav';

describe('a menu tap with unsaved changes', () => {
  it('keeps the lit item until the answer; leaving then moves it', () => {
    const { result } = renderHook(() => useNavStore('Home'));
    act(() => result.current.openHub('settings', 'profile'));
    expect(result.current.lit).toBe('Settings');
    let leave: (() => void) | null = null;
    const off = registerUnsavedGuard(((proceed: () => void) => {
      leave = proceed;
      return true;
    }) as unknown as Parameters<typeof registerUnsavedGuard>[0]);
    act(() => result.current.go('Events'));
    expect(leave).not.toBeNull();
    expect(result.current.lit).toBe('Settings'); // asked, not answered: Settings stays lit
    off();
    act(() => leave!());
    expect(result.current.lit).toBe('Events');
  });
});
