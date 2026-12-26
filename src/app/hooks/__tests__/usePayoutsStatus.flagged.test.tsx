// Money walk, Dec 25: a musician tapped "I haven't received this" and the admin's Money kept saying nothing.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ notes: vi.fn() }));
const data: Record<string, unknown[]> = {
  events: [{ id: 'g1', band_id: 'b1', title: 'Montauk party', event_type: 'gig', status: 'completed', event_date: '2026-11-01', start_time: '20:00', end_time: '23:00', currency: 'USD' }],
  event_members: ['ava', 'sam'].map((user_id) => ({ event_id: 'g1', user_id, status: 'confirmed' })),
};
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: data[table], error: null }).then(ok) };
      for (const m of ['select', 'eq', 'or', 'gte', 'lte', 'order', 'limit', 'in']) q[m] = () => q;
      return q;
    },
  },
}));
vi.mock('@/lib/services/payouts', () => ({
  getEventMemberPayouts: async () => ({ data: ['ava', 'sam'].map((user_id) => ({ event_id: 'g1', user_id, fee: 250, paid_at: '2026-11-05T10:00:00Z', received_at: null })), error: null, receiptsSupported: true }),
  getPayoutNotes: mocks.notes,
}));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: async () => ({ data: [], error: null }) }));

import { usePayoutsStatus } from '../usePayoutsDue';

const note = { eventId: 'g1', userId: 'ava', paidBy: null, paidByName: null, flaggedAt: '2026-11-08T10:00:00Z', flagNote: null };
beforeEach(() => mocks.notes.mockReset());

describe('usePayoutsStatus: a payout a musician says has not arrived', () => {
  it('an admin gets who said so, and when', async () => {
    mocks.notes.mockResolvedValue({ data: [note], error: null, supported: true });
    const { result } = renderHook(() => usePayoutsStatus('b1', 'leo', true));
    await waitFor(() => expect(result.current.awaiting).toHaveLength(2));
    expect(result.current.awaiting.map((a) => [a.userId, a.flaggedAt])).toEqual([['ava', '2026-11-08T10:00:00Z'], ['sam', undefined]]);
  });
  it('the notes unread: the payouts still wait to be confirmed', async () => {
    mocks.notes.mockResolvedValue({ data: [], error: new Error('offline'), supported: true });
    const { result } = renderHook(() => usePayoutsStatus('b1', 'leo', true));
    await waitFor(() => expect(result.current.awaiting).toHaveLength(2));
  });
  it('a member never asks for them here', async () => {
    const { result } = renderHook(() => usePayoutsStatus('b1', 'ava', false));
    await waitFor(() => expect(result.current.awaiting).toHaveLength(1));
    expect(mocks.notes).not.toHaveBeenCalled();
  });
});
