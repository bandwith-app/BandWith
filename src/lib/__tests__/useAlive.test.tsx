// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAlive } from '@/lib/useAlive';

describe('useAlive', () => {
  it('true while mounted, false once the component is gone (late answers are dropped)', () => {
    const { result, unmount } = renderHook(() => useAlive());
    const alive = result.current;
    expect(alive.current).toBe(true);
    unmount();
    expect(alive.current).toBe(false);
  });
});
