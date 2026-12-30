import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useKeptReason } from '@/lib/keptReason';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// Walk A5: a reason typed on a suggestion was lost on Back, without asking.
describe('the reason an admin is writing', () => {
  it('is there again at the next opening, one per answer, until sent or emptied', () => {
    const open = (id: string) => renderHook(() => useKeptReason('suggestion-reason', 'u1', id));
    const first = open('s1');
    act(() => first.result.current[1]('Too fast for the room'));
    first.unmount();
    expect(open('s2').result.current[0]).toBe('');
    const again = open('s1');
    expect(again.result.current[0]).toBe('Too fast for the room');
    act(() => again.result.current[2]());
    again.unmount();
    expect(open('s1').result.current[0]).toBe('');
  });
});
