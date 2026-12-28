// @vitest-environment jsdom
/** Walk L1: an invite and a join request were drawn on the same spot, and Back left the app. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/services/invitations', () => ({
  getMyPendingInvitations: vi.fn(async () => [{ id: 'i1', bandId: 'b2', bandName: 'Harbor Lights', inviterName: 'Sam', memberCount: 3, role: 'member', bandLogoUrl: null }]),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  decideJoinRequest: vi.fn(),
  InviteError: class extends Error {},
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn() }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null }));
vi.mock('@/lib/supabase', () => {
  const rows: Record<string, unknown[]> = {
    band_join_requests: [{ id: 'r1', band_id: 'b1', accepted_email: 'riley@example.com', expires_at: null, created_at: '2027-01-02T10:00:00Z' }],
    bands: [{ id: 'b1', name: 'The Night Shift' }],
    notifications: [],
  };
  const query = (table: string) => {
    const q: unknown = new Proxy(function () {}, {
      get: (_t, p) => (p === 'then' ? (done: (v: unknown) => void) => done({ data: rows[table] ?? [], error: null }) : () => q),
    });
    return q;
  };
  return { supabase: { from: query } };
});

import { handleBackFromStack } from '@/lib/backStack';
import { PendingInvitesPrompt } from '../PendingInvitesPrompt';
import { JoinRequestsPrompt } from '../JoinRequestsPrompt';

afterEach(cleanup);
const invite = () => screen.queryByRole('heading', { name: /invited you to join Harbor Lights/ });
const request = () => screen.queryByRole('heading', { name: /wants to join The Night Shift/ });

describe('the invite and join request cards', () => {
  it('come one at a time, the invite first; Back puts each one off', async () => {
    render(
      <>
        <JoinRequestsPrompt userId="u1" />
        <PendingInvitesPrompt userId="u1" onJoined={() => {}} />
      </>,
    );
    await screen.findByRole('heading', { name: /invited you to join Harbor Lights/ });
    expect(request()).toBeNull();
    act(() => void expect(handleBackFromStack()).toBe(true));
    await screen.findByRole('heading', { name: /wants to join The Night Shift/ });
    await vi.waitFor(() => expect(invite()).toBeNull());
    act(() => void expect(handleBackFromStack()).toBe(true));
    await vi.waitFor(() => expect(request()).toBeNull());
  });
});
