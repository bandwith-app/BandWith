/** Third walk Q5: a sub asked from the gig's page over Home left Home's card on "Find a sub". */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ reads: 0, rpc: vi.fn(async () => ({ data: [{ id: 'r1', token: 't', status: 'pending' }], error: null })) }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: h.rpc, from: vi.fn() } }));
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listSubPlaces: vi.fn(async () => ({ covered: new Set<string>(), asked: new Map([['reads', [++h.reads]]]) })),
}));

import { openDeputyRequest } from '@/lib/services/deputies';
import { useSubPlaces } from '../useAdminAsks';

describe('Home’s "Find a sub" card', () => {
  it('is read again as soon as a sub is asked', async () => {
    renderHook(() => useSubPlaces('b1', ['e1'], 'same'));
    await waitFor(() => expect(h.reads).toBe(1));
    await act(async () => void (await openDeputyRequest({ eventId: 'e1', deputyId: 'd1' })));
    await waitFor(() => expect(h.reads).toBe(2));
  });
});
