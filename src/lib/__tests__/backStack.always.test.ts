import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSystemBack, handleBackFromStack, backDepth } from '@/lib/backStack';

describe('backStack: a layer drawn over every page', () => {
  it('is asked below the floor of a page opened after it (the guided tour over Home\u2019s next gig)', () => {
    let tourBack = 0;
    renderHook(() => useSystemBack(true, () => { tourBack++; return true; }, { always: true }));
    const floor = backDepth();
    expect(handleBackFromStack(floor)).toBe(true);
    expect(tourBack).toBe(1);
  });

  it('a plain layer below the floor is not asked', () => {
    let asked = 0;
    renderHook(() => useSystemBack(true, () => { asked++; return true; }));
    const floor = backDepth();
    expect(handleBackFromStack(floor)).toBe(false);
    expect(asked).toBe(0);
  });
});
