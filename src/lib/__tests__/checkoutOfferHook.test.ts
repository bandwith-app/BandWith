import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

/**
 * The Plan screen tells "still loading" (null) from "no way to buy here": an
 * offer that could not be read is a closed offer, never a forever-null one,
 * so the screen can offer Manage subscription instead of nothing (12-07).
 */
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) }, isDemoMode: false }));

import { checkoutOpen, useCheckoutOffer } from '@/lib/checkout';

describe('useCheckoutOffer', () => {
  it('an offer the server could not answer comes back closed, not null', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const { result } = renderHook(() => useCheckoutOffer('b1', 'pro', true));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toMatchObject({ ok: false, reason: 'unavailable', plan: 'pro' });
    expect(checkoutOpen(result.current)).toBe(false);
  });

  it('a readable offer is passed through', async () => {
    rpc.mockResolvedValue({ data: { ok: true, reason: null, plan: 'bandleader', offering: 'founder', sandbox: false }, error: null });
    const { result } = renderHook(() => useCheckoutOffer('b1', 'bandleader', true));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toMatchObject({ ok: true, plan: 'bandleader', offering: 'founder' });
  });

  it('stays null while disabled', () => {
    rpc.mockClear();
    const { result } = renderHook(() => useCheckoutOffer('b1', 'pro', false));
    expect(result.current).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
