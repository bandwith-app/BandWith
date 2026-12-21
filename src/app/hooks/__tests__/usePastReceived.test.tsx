/**
 * Block 7 review L8: on a gig the viewer manages, the receipts read are every
 * member's, so another musician's "Received" made the viewer's own payout,
 * sent and not confirmed yet, count as confirmed. Only the viewer's counts.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/payouts', () => ({
  getPayoutReceipts: async () => ({
    data: [
      { event_id: 'fest', user_id: 'leo', received_at: '2026-11-12T10:00:00Z', by_member: true, by_admin: false },
      { event_id: 'gala', user_id: 'me', received_at: '2026-11-13T10:00:00Z', by_member: true, by_admin: false },
    ],
    error: null,
    supported: true,
  }),
}));

import { usePastReceived } from '../usePastReceived';

describe('usePastReceived (review L8)', () => {
  it('only the viewer’s own receipt makes their payout confirmed', async () => {
    const { result } = renderHook(() => usePastReceived([], ['fest', 'gala']));
    await waitFor(() => expect(Object.keys(result.current.ownConfirmed)).toHaveLength(2));
    expect(result.current.ownConfirmed).toEqual({ fest: false, gala: true });
  });
});
