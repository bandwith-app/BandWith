/** Walk 3-T, noticed: a gig made with no signal said "Couldn't load the rehearsals": there are none yet. */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const rpc = vi.hoisted(() => vi.fn(async () => ({ data: null, error: { message: 'invalid input syntax for type uuid' } })));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: new TypeError('Failed to fetch') }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc }, isDemoMode: false };
});

import { useGigRehearsals } from '../services/rehearsalSubs';

describe('rehearsals of a gig that is only on this phone', () => {
  it('are none, with nothing asked and no error', async () => {
    const { result } = renderHook(() => useGigRehearsals('offline_123'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toMatchObject({ rehearsals: [], error: false });
    expect(rpc).not.toHaveBeenCalled();
  });
});
