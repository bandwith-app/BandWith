import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';

/**
 * UX review 12-15, Invite member: the Role picker sat under the Invite button
 * (you invited before choosing), the new person was "User not found", and the
 * roles said "Can view band content". Now Access comes first, the line says
 * what happens next, and each access says what that person sees.
 */
const band = { id: 'b1', name: 'Velvet Static' };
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

afterEach(cleanup);

describe('Invite member sheet', () => {
  it('asks for access before the Invite button and says what each access sees', async () => {
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /invite member/i }));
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
    fireEvent.click(await screen.findByRole('button', { name: /invite member/i }));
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
    fireEvent.click(await screen.findByRole('button', { name: /invite member/i }));
    fireEvent.change(screen.getByPlaceholderText('Name or email address…'), { target: { value: 'nin' } });
    expect(await screen.findByText('Pick who to invite.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Invite' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Nino Park/ }));
    expect((screen.getByRole('button', { name: 'Invite Nino Park' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('Pick who to invite.')).toBeNull();
    found.mockResolvedValue({ data: [], error: null });
  });
});
