/** Review of walk 2-L3: an invite link tapped while the Calendar or Chat is open shows its invite there and then. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const pending = vi.fn();
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/invitations')>()),
  getMyPendingInvitations: () => pending(),
  previewInvitation: vi.fn(async () => ({ email: 'leo@example.com', band: { id: 'b9', name: 'Velvet Static' } })),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { email: 'leo@example.com' }, refreshProfile: vi.fn() }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ bands: [] }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { PendingInvitesPrompt } from '../PendingInvitesPrompt';
import InviteLinkNotice from '../InviteLinkNotice';

afterEach(cleanup);

it('shows the invite at once, away from Home', async () => {
  pending.mockResolvedValue([{ id: 'i1', bandId: 'b9', bandName: 'Velvet Static', role: 'member', memberCount: 4, expiresAt: null }]);
  const view = render(<PendingInvitesPrompt userId="me" away onJoined={() => {}} />);
  await waitFor(() => expect(pending).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull();
  view.rerender(
    <>
      <PendingInvitesPrompt userId="me" away onJoined={() => {}} />
      <InviteLinkNotice token="t1" onDone={() => {}} onSignOut={() => {}} />
    </>,
  );
  expect(await screen.findByRole('button', { name: 'Decline' })).toBeInTheDocument();
});
