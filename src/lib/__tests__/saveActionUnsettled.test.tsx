/** 12-26: Save waits while nothing changed, but not after a save with no answer: the old values typed back still need it. */
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSaveAction } from '../saveAction';

describe('useSaveAction: unsettled', () => {
  it('from a save that failed until one goes through, typing included', async () => {
    let fails = true;
    const { result } = renderHook(() =>
      useSaveAction(async () => { if (fails) throw new Error('Failed to fetch'); }, { fallback: 'Not saved' }),
    );
    expect(result.current.unsettled).toBe(false);
    await act(async () => { await result.current.run(); });
    act(() => result.current.reset());
    expect(result.current.error).toBeNull();
    expect(result.current.unsettled).toBe(true);
    fails = false;
    await act(async () => { await result.current.run(); });
    expect(result.current.unsettled).toBe(false);
  });
});
