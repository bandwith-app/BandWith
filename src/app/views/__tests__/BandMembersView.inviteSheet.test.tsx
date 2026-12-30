import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act, within } from '@testing-library/react';

/**
 * UX review 12-15, the sheet for one person: the Role picker sat under the Invite button
 * (you invited before choosing), the new person was "User not found", and the
 * roles said "Can view band content". Now Access comes first, the line says
 * what happens next, and each access says what that person sees.
 */
const band = { id: 'b1', name: 'Velvet Static' };
const linkNow = vi.hoisted(() => ({ link: null as unknown }));
const sent = vi.hoisted(() => vi.fn());
const { found } = vi.hoisted(() => ({ found: vi.fn(async (..._a: unknown[]) => ({ data: [] as unknown[], error: null })) }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    selectedBand: band,
    bands: [band],
    loading: false,
    error: null,
    isAdmin: true,
    refreshBands: vi.fn(async () => {}),
    refreshMembers: vi.fn(),
  }),
  useOptionalBand: () => undefined,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, profile: { id: 'me', full_name: 'Leo M.' } }) }));
vi.mock('@/lib/services/invitations', async (orig) => ({ ...(await orig<object>()), inviteToBand: sent }));
/** A server without the band's link (368): the email sheet by itself; the link has InviteBandSheet.test.tsx. */
vi.mock('@/lib/services/bandLink', async (orig) => ({ ...(await orig<object>()), getBandLink: async () => linkNow.link }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/bands', () => ({
  getBandMembers: vi.fn(async () => ({
    data: [{ id: 'm1', user_id: 'me', band_id: 'b1', role: 'admin', is_active: true, instrument: 'Vocals', profile: { id: 'me', full_name: 'Leo M.', email: 'leo@example.com' } }],
    error: null,
  })),
  removeMember: vi.fn(),
  updateMemberRole: vi.fn(),
  updateMemberBandDetails: vi.fn(),
  searchUsers: (...a: unknown[]) => found(...a),
}));
vi.mock('@/app/components/band/DeputiesSection', () => ({ DeputiesSection: () => null }));
vi.mock('@/app/components/band/PendingInvitesSection', () => ({ PendingInvitesSection: () => null }));
vi.mock('@/app/components/band/MemberDetail', () => ({ MemberDetail: () => null }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { BandMembersView } from '../BandMembersView';
import { requestInviteSheet } from '@/app/components/notifications/InviteNoticeActions';

afterEach(cleanup);

describe('One person by email', () => {
  it('asks for access before the Invite button and says what each access sees', async () => {
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /invite the band/i }));
    expect(screen.getByText('Access')).toBeTruthy();
    expect(screen.getByText('Sees gigs, rehearsals and songs, and only their own fee')).toBeTruthy();
    expect(screen.getByText('Edits everything, sees clients and money')).toBeTruthy();

    vi.useFakeTimers();
    fireEvent.change(screen.getByPlaceholderText('Name or email address…'), { target: { value: 'ana@example.com' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    vi.useRealTimers();

    const invite = await screen.findByRole('button', { name: 'Invite ana@example.com' });
    expect(screen.getByText('Not on BandWith yet. We’ll email them a link to join Velvet Static.')).toBeTruthy();
    const member = screen.getByRole('button', { name: /^Member/ });
    // The access choice comes first in the sheet, then the Invite button.
    expect(member.compareDocumentPosition(invite) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the Invite button is always there, quiet until it knows who, and says what is missing', async () => {
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /invite the band/i }));
    const quiet = screen.getByRole('button', { name: 'Invite' }) as HTMLButtonElement;
    expect(quiet.disabled).toBe(true);
    expect(screen.getByText('Type a name or an email.')).toBeTruthy();
  });

  it('more people found: pick one, and the one button carries the name', async () => {
    found.mockResolvedValue({ data: [
      { id: 'u-nina', full_name: 'Nina Diaz', email: 'nina@example.com' },
      { id: 'u-nino', full_name: 'Nino Park', email: 'nino@example.com' },
    ], error: null });
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /invite the band/i }));
    fireEvent.change(screen.getByPlaceholderText('Name or email address…'), { target: { value: 'nin' } });
    expect(await screen.findByText('Pick who to invite.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Invite' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Nino Park/ }));
    expect((screen.getByRole('button', { name: 'Invite Nino Park' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('Pick who to invite.')).toBeNull();
    found.mockResolvedValue({ data: [], error: null });
  });

  // People walk 12-27, A10: the way to share stood under everything, below the fold, with "Type a name or an email." on the button.
  it('after sending, what happened is first and the one button shares it; the next name brings Invite back', async () => {
    const share = vi.fn(async (_: { text: string }) => {});
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    sent.mockResolvedValue({ kind: 'invited', token: 'tok-9', inviteUrl: 'https://app.example.com/?invite=tok-9', emailSent: true });
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /invite the band/i }));
    const search = () => screen.getByPlaceholderText('Name or email address…');
    fireEvent.change(search(), { target: { value: 'ana@example.com' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Invite ana@example.com' }));
    const said = await screen.findByText('Invite emailed to ana@example.com. You can also share it directly.');
    expect(said.compareDocumentPosition(search()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Type a name or an email.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Share invite' }));
    await vi.waitFor(() => expect(share).toHaveBeenCalled());
    // A2: another address only gets to ask again, so the message says which one it is for.
    const { text } = share.mock.calls[0][0];
    expect(text).toContain('Sign up with ana@example.com.');
    expect(text).toContain('https://app.example.com/?invite=tok-9');
    // Second walk, A7: with where the app is, on both stores.
    expect(text).toMatch(/App Store: https:\/\/apps\.apple\.com\/\S+\nGoogle Play: https:\/\/play\.google\.com\/\S+$/);
    fireEvent.change(search(), { target: { value: 'b' } });
    expect(screen.getByRole('button', { name: 'Invite' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share invite' })).toBeNull();
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });

  it('368: the band’s one link first, one person by email a row in it', async () => {
    linkNow.link = { state: 'on', token: 'tok-1', expiresAt: '2027-01-27T12:00:00Z', madeBy: 'Leo M.' };
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /invite the band/i }));
    expect(await screen.findByTestId('band-link-url')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /One person by email/ }));
    expect(await screen.findByRole('dialog', { name: 'One person by email' })).toBeTruthy();
    linkNow.link = null;
  });
});

describe('Invite member asked from another page', () => {
  // The email sheet's own: the link's sheet, up while the link is read, may still be on its way out.
  const cancel = async () => fireEvent.click(within(await screen.findByRole('dialog', { name: 'One person by email' })).getByRole('button', { name: /^(close|cancel)$/i }));

  it('cancelled, Members leaves with its sheet', async () => {
    const onClose = vi.fn();
    requestInviteSheet();
    render(<BandMembersView onClose={onClose} />);
    await screen.findByPlaceholderText('Name or email address…');
    await cancel();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asked while Members was already on screen, cancelled, Members stays', async () => {
    const onClose = vi.fn();
    render(<BandMembersView onClose={onClose} />);
    await screen.findByRole('button', { name: /invite the band/i });
    act(() => requestInviteSheet());
    await screen.findByPlaceholderText('Name or email address…');
    await cancel();
    expect(onClose).not.toHaveBeenCalled();
  });
});
