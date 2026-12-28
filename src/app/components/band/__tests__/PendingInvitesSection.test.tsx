import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

// Band members → Invited: admins see who hasn't joined yet and can send the
// invite again, copy its link or cancel it (migration 166).

const list = vi.fn();
const cancel = vi.fn();
const invite = vi.fn();
vi.mock('@/lib/services/invitations', async (orig) => ({
  AlreadyInBandError: (await orig<typeof import('@/lib/services/invitations')>()).AlreadyInBandError,
  listBandInvitations: (...a: unknown[]) => list(...a),
  cancelInvitation: (...a: unknown[]) => cancel(...a),
  inviteToBand: (...a: unknown[]) => invite(...a),
  inviteLink: (token: string) => `https://app.bandwith.fun/?invite=${token}`,
}));

import { PendingInvitesSection } from '../PendingInvitesSection';

const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
const past = new Date(Date.now() - 2 * 86_400_000).toISOString();
const waiting = {
  id: 'i1', email: 'salvo@example.com', role: 'admin' as const, status: 'waiting' as const,
  sentAt: past, expiresAt: future, emailSent: true, token: 'tok-1', inviterName: 'Gianluca', hasAccount: false,
  emailHidden: false, inviteeName: null,
};
const expired = {
  id: 'i2', email: 'late@example.com', role: 'member' as const, status: 'expired' as const,
  sentAt: past, expiresAt: past, emailSent: true, token: 'tok-2', inviterName: null, hasAccount: false,
  emailHidden: false, inviteeName: null,
};

// 232 (privacy P13): someone with an account, invited from the search.
const hidden = {
  id: 'i3', email: 'ni•••@example.com', role: 'member' as const, status: 'waiting' as const,
  sentAt: past, expiresAt: future, emailSent: false, token: 'tok-3', inviterName: 'Gianluca', hasAccount: true,
  emailHidden: true, inviteeName: 'Nina New',
};

const openMenu = (email: string) => fireEvent.click(screen.getByRole('button', { name: `Actions for ${email}` }));

describe('PendingInvitesSection', () => {
  beforeEach(() => {
    list.mockReset();
    cancel.mockReset();
    invite.mockReset();
  });

  // Review L1: "Try again" can never work for someone who joined meanwhile.
  it('Send again for someone already in the band says so, not "Try again"', async () => {
    const { AlreadyInBandError } = await import('@/lib/services/invitations');
    list.mockResolvedValue({ invites: [waiting], unavailable: false });
    invite.mockRejectedValue(new AlreadyInBandError());
    render(<PendingInvitesSection bandId="b1" />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    expect(await screen.findByText('salvo@example.com is already in this band')).toBeTruthy();
    expect(screen.queryByText(/Try again/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Send again/ })).toBeNull();
  });

  it('who joined meanwhile leaves the list at once, and the message stays', async () => {
    const { AlreadyInBandError } = await import('@/lib/services/invitations');
    list.mockResolvedValueOnce({ invites: [waiting], unavailable: false }).mockResolvedValue({ invites: [], unavailable: false });
    invite.mockRejectedValue(new AlreadyInBandError());
    render(<PendingInvitesSection bandId="b1" />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Actions for salvo@example.com' })).toBeNull());
    expect(screen.getByText('salvo@example.com is already in this band')).toBeTruthy();
  });

  it('lists who is waiting and who expired', async () => {
    list.mockResolvedValue({ invites: [waiting, expired], unavailable: false });
    render(<PendingInvitesSection bandId="b1" />);
    const items = await screen.findAllByRole('listitem');
    expect(list).toHaveBeenCalledWith('b1');
    expect(screen.getByRole('heading', { name: 'Invited' })).toBeTruthy();
    expect(within(items[0]).getByText('salvo@example.com')).toBeTruthy();
    expect(within(items[0]).getByText('Not accepted yet')).toBeTruthy();
    expect(within(items[0]).getByText(/Admin/)).toBeTruthy();
    expect(within(items[1]).getByText('Expired')).toBeTruthy();
  });

  it('shows nothing when no one is waiting', async () => {
    list.mockResolvedValue({ invites: [], unavailable: false });
    const { container } = render(<PendingInvitesSection bandId="b1" />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('sends the invite again with the same email and role, then reloads', async () => {
    list.mockResolvedValue({ invites: [waiting], unavailable: false });
    invite.mockResolvedValue({ kind: 'invited', token: 'tok-1', inviteUrl: null, emailSent: true });
    render(<PendingInvitesSection bandId="b1" inviterName="Gianluca" />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    await waitFor(() =>
      expect(invite).toHaveBeenCalledWith({ bandId: 'b1', email: 'salvo@example.com', role: 'admin', inviterName: 'Gianluca' }),
    );
    await screen.findByText('Invite sent again to salvo@example.com.');
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('an account invited from the search: their name and the masked address; sent again by the invite id, never the masked text (232)', async () => {
    list.mockResolvedValue({ invites: [hidden], unavailable: false });
    invite.mockResolvedValue({ kind: 'existing_user', token: 'tok-3', inviteUrl: null, emailSent: true });
    render(<PendingInvitesSection bandId="b1" inviterName="Gianluca" />);
    await screen.findByText('Nina New');
    expect(screen.getByText('ni•••@example.com')).toBeTruthy();
    openMenu('Nina New');
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    await waitFor(() =>
      expect(invite).toHaveBeenCalledWith({ bandId: 'b1', invitationId: 'i3', role: 'member', inviterName: 'Gianluca' }),
    );
    expect(JSON.stringify(invite.mock.calls)).not.toContain('•••');
    await screen.findByText('Invite sent again to Nina New.');
  });

  // Dec 20 feedback 199: "sent again" only when the email went.
  it('Send again whose email did not go says so, with Share the link and Try again (199)', async () => {
    list.mockResolvedValue({ invites: [waiting], unavailable: false });
    invite.mockResolvedValue({ kind: 'invited', token: 'tok-1', inviteUrl: null, emailSent: false });
    render(<PendingInvitesSection bandId="b1" bandName="Velvet Static" inviterName="Gianluca" />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    expect(await screen.findByText('Email not sent to salvo@example.com')).toBeTruthy();
    expect(screen.queryByText('Invite sent again to salvo@example.com.')).toBeNull();
    // Second walk, A7: the shared message says which address, and where the app is.
    const share = vi.fn(async (_: { text: string }) => {});
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Share the link' }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0].text).toMatch(/^Join Velvet Static on BandWith[^]*Sign up with salvo@example\.com\.\n[^]*invite=tok-1\nApp Store: \S+\nGoogle Play: \S+$/);
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    // Try again sends it again; this time it goes.
    invite.mockResolvedValue({ kind: 'invited', token: 'tok-1', inviteUrl: null, emailSent: true });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Invite sent again to salvo@example.com.');
    expect(screen.queryByText('Email not sent to salvo@example.com')).toBeNull();
  });

  // Review L2: within 10 minutes of an email that went, Send again is refused (429): it already went.
  it('Send again right after an email that went says it went a few minutes ago', async () => {
    list.mockResolvedValue({ invites: [waiting], unavailable: false });
    invite.mockResolvedValue({ kind: 'invited', token: 'tok-1', inviteUrl: null, emailSent: false, emailRecent: true });
    render(<PendingInvitesSection bandId="b1" inviterName="Gianluca" />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    expect(await screen.findByText('Email already sent to salvo@example.com a few minutes ago.')).toBeTruthy();
    expect(screen.queryByText('Email not sent to salvo@example.com')).toBeNull();
  });

  it('a waiting invite whose email never went is tagged Email not sent (199)', async () => {
    list.mockResolvedValue({ invites: [{ ...waiting, emailSent: false }], unavailable: false });
    render(<PendingInvitesSection bandId="b1" />);
    const item = await screen.findByRole('listitem');
    expect(within(item).getByText('Email not sent')).toBeTruthy();
  });

  it('an account told by email too reads In the app and by email (201)', async () => {
    list.mockResolvedValue({ invites: [{ ...hidden, emailSent: true }], unavailable: false });
    render(<PendingInvitesSection bandId="b1" />);
    const item = await screen.findByRole('listitem');
    expect(within(item).getByText(/In the app and by email/)).toBeTruthy();
    // Narrow screens wrap the line instead of cutting it with an ellipsis.
    expect(within(item).getByText(/In the app and by email/).className).not.toMatch(/\btruncate\b/);
  });

  it('copies the invite link', async () => {
    list.mockResolvedValue({ invites: [waiting], unavailable: false });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<PendingInvitesSection bandId="b1" />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Copy link/ }));
    expect(writeText).toHaveBeenCalledWith('https://app.bandwith.fun/?invite=tok-1');
    await screen.findByText('Link copied');
  });

  it('cancels only after confirming', async () => {
    list.mockResolvedValue({ invites: [waiting, expired], unavailable: false });
    cancel.mockResolvedValue(undefined);
    render(<PendingInvitesSection bandId="b1" />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Cancel invite/ }));
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel it' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('i1'));
    await waitFor(() => expect(screen.queryByText('salvo@example.com')).toBeNull());
    expect(screen.getByText('late@example.com')).toBeTruthy();
  });

  it('reloads when a new invite is sent from the screen', async () => {
    list.mockResolvedValue({ invites: [waiting], unavailable: false });
    const { rerender } = render(<PendingInvitesSection bandId="b1" reloadKey={0} />);
    await screen.findByText('salvo@example.com');
    rerender(<PendingInvitesSection bandId="b1" reloadKey={1} />);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  // Re-check of #756: an error from before stayed over a list read again.
  it('the list read again: an older error goes', async () => {
    list.mockResolvedValue({ invites: [waiting], unavailable: false });
    invite.mockRejectedValue(new Error('boom'));
    const { rerender } = render(<PendingInvitesSection bandId="b1" reloadKey={0} />);
    await screen.findByText('salvo@example.com');
    openMenu('salvo@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    expect(await screen.findByText(/We couldn’t send the invite/)).toBeTruthy();
    rerender(<PendingInvitesSection bandId="b1" reloadKey={1} />);
    await waitFor(() => expect(screen.queryByText(/We couldn’t send the invite/)).toBeNull());
  });
});
