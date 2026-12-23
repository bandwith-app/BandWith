import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

/**
 * The Plan screen tells "still loading" (null) from "no way to buy here": an
 * offer that could not be read is a closed offer, never a forever-null one,
 * so the screen can offer Manage subscription instead of nothing (12-07).
 */
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) }, isDemoMode: false }));

import { checkoutOpen, useCheckoutOffer } from '@/lib/checkout';

describe('useCheckoutOffer', () => {
  beforeEach(() => void rpc.mockReset());

  it('an offer the server could not answer comes back closed, not null', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const { result } = renderHook(() => useCheckoutOffer('b1', 'pro', true));
    await waitFor(() => expect(result.current).not.toBeNull(), { timeout: 5000 });
    expect(rpc).toHaveBeenCalledTimes(2); // asked once more by itself
    expect(result.current).toMatchObject({ ok: false, reason: 'unavailable', plan: 'pro' });
    expect(checkoutOpen(result.current)).toBe(false);
  });

  it('a readable offer is passed through', async () => {
    rpc.mockResolvedValue({ data: { ok: true, reason: null, plan: 'bandleader', offering: 'founder', sandbox: false }, error: null });
    const { result } = renderHook(() => useCheckoutOffer('b1', 'bandleader', true));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toMatchObject({ ok: true, plan: 'bandleader', offering: 'founder' });
  });

  it('a server that never answers: closed in the end, not loading for ever', async () => {
    vi.useFakeTimers();
    rpc.mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(() => useCheckoutOffer('b1', 'pro', true));
    await act(async () => void (await vi.advanceTimersByTimeAsync(25_000)));
    expect(result.current).toMatchObject({ reason: 'unavailable' });
    unmount();
    vi.useRealTimers();
  });

  it('stays null while disabled', () => {
    rpc.mockClear();
    const { result } = renderHook(() => useCheckoutOffer('b1', 'pro', false));
    expect(result.current).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
