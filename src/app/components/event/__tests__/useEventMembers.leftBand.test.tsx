/**
 * Review of #736, L7 (cases 192, 289): when Jonah leaves the band, 292 turns
 * his answers for the gigs to come into "declined". The lineup then read
 * "Jonah R. · DECLINED", as if he had said no. A member no longer in the band
 * reads "No longer in the band"; a member who said no still reads DECLINED.
 * Made-up band and people (New York area).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, waitFor, cleanup, render, screen } from '@testing-library/react';

const db = vi.hoisted(() => ({
  rows: [
    { user_id: 'u-1', status: 'confirmed', role: 'Guitar' },
    { user_id: 'u-2', status: 'declined', role: 'Bass' },
    { user_id: 'u-jonah', status: 'declined', role: 'Bass' },
  ],
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: db.rows, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn(async () => ({ data: [], error: null })) } };
});
vi.mock('@/lib/services/payouts', () => ({
  getEventMemberPayouts: vi.fn(async () => ({ data: [], error: null })),
  markEventPayouts: vi.fn(),
  setMemberPayout: vi.fn(),
}));
vi.mock('@/lib/services/lineupNames', () => ({ lineupNames: vi.fn(async () => new Map([['u-jonah', 'Jonah R.']])) }));

import { useEventMembers } from '../useEventMembers';
import { MemberRow } from '../parts';

const band = {
  id: 'band-1',
  members: [
    { user_id: 'u-1', profile: { full_name: 'Maya Brooks' }, role: 'admin' },
    { user_id: 'u-2', profile: { full_name: 'Sam Ortiz' }, role: 'member' },
  ],
};
const opts = { eventId: 'evt-1', bandId: 'band-1', currentUserId: 'u-1', bands: [band], selectedBand: band };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('L7: a member who left the band is not shown as "declined"', () => {
  it('the lineup marks who is no longer in the band', async () => {
    const { result } = renderHook(() => useEventMembers(opts as any));
    await waitFor(() => expect(result.current.members?.length).toBe(3));
    const byId = Object.fromEntries(result.current.members!.map((m) => [m.userId, m]));
    expect(byId['u-jonah'].leftBand).toBe(true);
    expect(byId['u-2'].leftBand).toBeFalsy();
    expect(byId['u-1'].leftBand).toBeFalsy();
  });

  it('the row reads No longer in the band for him, DECLINED for a member who said no', () => {
    const base = { initials: 'JR', role: 'Bass', fee: 0 };
    render(
      <>
        <MemberRow member={{ ...base, userId: 'u-jonah', name: 'Jonah R.', status: 'declined', leftBand: true } as any} />
        <MemberRow member={{ ...base, userId: 'u-2', name: 'Sam Ortiz', status: 'declined' } as any} />
      </>,
    );
    expect(screen.getByText('No longer in the band')).toBeTruthy();
    expect(screen.getAllByText('DECLINED')).toHaveLength(1);
  });
});
