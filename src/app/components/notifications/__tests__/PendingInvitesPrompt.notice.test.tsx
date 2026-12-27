/**
 * Dec 20 feedback 203: tapping a band-invite notice whose invite is gone
 * says why (expired, already answered, or couldn't load with Try again),
 * instead of a plain Home.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup, act } from '@testing-library/react';

const pending = vi.fn();
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/invitations')>()),
  getMyPendingInvitations: () => pending(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(async () => {}),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn() }) }));
const bands = vi.hoisted(() => ({ list: [] as { id: string }[] }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ bands: bands.list }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { PendingInvitesPrompt, openInviteNotice } from '../PendingInvitesPrompt';

const velvet = { id: 'i1', bandId: 'b9', bandName: 'Velvet Static', role: 'member', memberCount: 4, expiresAt: null };

beforeEach(() => {
  pending.mockReset().mockResolvedValue([]);
  bands.list = [];
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(cleanup);

const tapNotice = async (bandId = 'b9') => {
  await act(async () => {
    openInviteNotice(bandId);
  });
};

describe('band invite notice (203)', () => {
  it('an invite no longer open: "This invite expired", ask the band for a new one', async () => {
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    await waitFor(() => expect(pending).toHaveBeenCalled());
    await tapNotice();
    const card = await screen.findByRole('dialog', { name: 'This invite expired' });
    expect(card.textContent).toContain('Ask the band for a new one.');
    fireEvent.click(within(card).getAllByRole('button', { name: 'Close' }).slice(-1)[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'This invite expired' })).toBeNull());
  });

  it('already in that band: "You already answered this invite"', async () => {
    bands.list = [{ id: 'b9' }];
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    await tapNotice();
    expect(await screen.findByRole('dialog', { name: 'You already answered this invite' })).toBeTruthy();
  });

  it('declined on this device: "You already answered this invite"', async () => {
    pending.mockResolvedValueOnce([velvet]);
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    // 202: Decline asks first.
    fireEvent.click(await screen.findByRole('button', { name: 'Decline invite' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Decline/ })).toBeNull());
    await tapNotice();
    expect(await screen.findByRole('dialog', { name: 'You already answered this invite' })).toBeTruthy();
  });

  it('Decline asked on one invite is not asked on the next (X, or another band’s notice)', async () => {
    const amber = { ...velvet, id: 'i2', bandId: 'b2', bandName: 'Amber Room' };
    pending.mockResolvedValue([velvet, amber]);
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    expect(screen.getByTestId('decline-confirm').textContent).toContain('Velvet Static');
    await tapNotice('b2');
    await screen.findByText(/Amber Room/);
    // Velvet Static's card, with its question, may still be sliding out.
    await waitFor(() => expect(screen.queryByTestId('decline-confirm')).toBeNull());
    expect(await screen.findByRole('button', { name: 'Decline' })).toBeTruthy();
  });

  it('the read failed: "Couldn’t load the invite" with Try again, which shows the invite', async () => {
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    await waitFor(() => expect(pending).toHaveBeenCalled());
    pending.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await tapNotice();
    const card = await screen.findByRole('dialog', { name: 'Couldn’t load the invite' });
    pending.mockResolvedValueOnce([velvet]);
    fireEvent.click(within(card).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Join' })).toBeTruthy();
  });

  it('the invite still open: the usual card, no message', async () => {
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    await waitFor(() => expect(pending).toHaveBeenCalled());
    pending.mockResolvedValue([velvet]);
    await tapNotice();
    expect(await screen.findByRole('button', { name: 'Join' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'This invite expired' })).toBeNull();
  });

  it('a failed read on launch is quiet and never crashes', async () => {
    pending.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    await waitFor(() => expect(pending).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
