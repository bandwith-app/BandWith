import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

/**
 * Dec 20 feedback, case 192: removing Jonah said only "loses access". His gigs
 * to come still counted him as confirmed, and nobody saw which gigs needed a
 * bass player. Now the sheet lists them before Remove; after it, each has
 * "Find a sub", which opens the gig over Band members (nothing closed under it).
 * Made-up band and people (New York area).
 */
const band = { id: 'b1', name: 'The Hudson Line' };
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
const remove = vi.fn();
/** Marta's role, and Jonah's: who else is an admin. */
const roles = vi.hoisted(() => ({ marta: 'member', jonah: 'member' }));
vi.mock('@/lib/services/bands', () => ({
  getBandMembers: vi.fn(async () => ({
    data: [
      { id: 'm1', user_id: 'me', band_id: 'b1', role: 'admin', is_active: true, instrument: 'Guitar', profile: { id: 'me', full_name: 'Leo M.', email: 'leo@example.com' } },
      { id: 'm2', user_id: 'u-jonah', band_id: 'b1', role: roles.jonah, is_active: true, instrument: 'Bass', profile: { id: 'u-jonah', full_name: 'Jonah R.', email: 'jonah@example.com' } },
      { id: 'm3', user_id: 'u-marta', band_id: 'b1', role: roles.marta, is_active: true, instrument: 'Bass', profile: { id: 'u-marta', full_name: 'Marta C.', email: 'marta@example.com' } },
    ],
    error: null,
  })),
  removeMember: (...a: unknown[]) => remove(...a),
  updateMemberRole: vi.fn(),
  updateMemberBandDetails: vi.fn(),
  searchUsers: vi.fn(async () => ({ data: [], error: null })),
}));
const gigs = vi.fn();
vi.mock('@/lib/services/lineupSpots', () => ({ listMemberGigsToCome: (...a: unknown[]) => gigs(...a) }));
vi.mock('@/app/components/band/DeputiesSection', () => ({ DeputiesSection: () => null }));
vi.mock('@/app/components/band/PendingInvitesSection', () => ({ PendingInvitesSection: () => null }));
// 199 (#737): it reads on its own and has its own "Try again".
vi.mock('@/app/components/band/JoinRequestsSection', () => ({ JoinRequestsSection: () => null }));
vi.mock('@/app/components/band/MemberDetail', () => ({ MemberDetail: () => null }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { BandMembersView } from '../BandMembersView';

beforeEach(() => {
  Object.assign(roles, { marta: 'member', jonah: 'member' });
  remove.mockReset().mockResolvedValue({ error: null });
  gigs.mockReset().mockResolvedValue({
    data: [
      { eventId: 'e1', title: 'Club night', date: '2027-01-15', role: 'Bass' },
      { eventId: 'e2', title: 'Rooftop Session', date: '2027-01-23', role: 'Bass' },
    ],
    error: null,
  });
});
afterEach(cleanup);

const askRemove = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Jonah R.' }));
  fireEvent.click(await screen.findByRole('button', { name: /Remove from band/ }));
};

// Third walk P2: the only admin read that "the other admins are told".
describe('the other admins are told only when there is one', () => {
  const words = async (which: { marta?: string; jonah?: string }, n = 2) => {
    Object.assign(roles, which);
    if (n === 1) gigs.mockResolvedValue({ data: [{ eventId: 'e1', title: 'Club night', date: '2027-01-15', role: 'Bass' }], error: null });
    render(<BandMembersView onClose={() => {}} />);
    await askRemove();
    return (await screen.findByText(/^Their spot opens on/)).textContent;
  };
  it('no other admin', async () => expect(await words({})).toBe('Their spot opens on 2 gigs: you find a sub on each.'));
  it('no other admin, one gig', async () => expect(await words({}, 1)).toBe('Their spot opens on 1 gig: you find a sub there.'));
  it('the only other admin is who goes', async () => expect(await words({ jonah: 'admin' })).toBe('Their spot opens on 2 gigs: you find a sub on each.'));
  it('another admin', async () => expect(await words({ marta: 'admin' })).toBe('Their spot opens on 2 gigs: you find a sub on each, and the other admins are told.'));
});

describe('192: removing a member shows the gigs that lose them', () => {
  it('lists the gigs before Remove, then each one offers Find a sub over Members', async () => {
    const onOpenEvent = vi.fn();
    const onClose = vi.fn();
    render(<BandMembersView onClose={onClose} onOpenEvent={onOpenEvent} />);
    await askRemove();
    await waitFor(() => expect(gigs).toHaveBeenCalledWith('b1', 'u-jonah'));
    const list = await screen.findByRole('list', { name: 'Gigs that lose Jonah R.' });
    expect(within(list).getByText('Club night')).toBeTruthy();
    expect(within(list).getByText('Rooftop Session')).toBeTruthy();
    expect(screen.getByText('Their spot opens on 2 gigs: you find a sub on each.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    });
    expect(remove).toHaveBeenCalledWith('m2', 'b1');
    const after = await screen.findByRole('list', { name: 'Gigs that need a sub' });
    fireEvent.click(within(after).getAllByRole('button', { name: 'Find a sub' })[0]);
    expect(onOpenEvent).toHaveBeenCalledWith('e1');
    // Band members stays beneath: closing the gig comes back here.
    expect(onClose).not.toHaveBeenCalled();
  });

  it("gigs that can't be read: never an empty list, and Remove waits", async () => {
    gigs.mockResolvedValue({ data: [], error: { message: 'Failed to fetch' } });
    render(<BandMembersView onClose={() => {}} />);
    await askRemove();
    expect(await screen.findByText('Couldn’t check Jonah R.’s gigs.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    gigs.mockResolvedValue({ data: [], error: null });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(await screen.findByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it("L8: a late answer about Jonah's gigs never lands in Marta's sheet", async () => {
    let answerJonah: (v: unknown) => void = () => {};
    gigs.mockImplementation((_band: string, uid: string) =>
      uid === 'u-jonah' ? new Promise((r) => { answerJonah = r; }) : Promise.resolve({ data: [], error: null }),
    );
    render(<BandMembersView onClose={() => {}} />);
    await askRemove();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Marta C.' }));
    fireEvent.click(await screen.findByRole('button', { name: /Remove from band/ }));
    expect(await screen.findByRole('button', { name: 'Remove' })).toBeTruthy();
    await act(async () => {
      answerJonah({ data: [{ eventId: 'e1', title: 'Club night', date: '2027-01-15', role: 'Bass' }], error: null });
    });
    expect(screen.queryByText('Club night')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Gigs that lose Marta C.' })).toBeNull();
  });

  it('a refused removal never shows the server text', async () => {
    gigs.mockResolvedValue({ data: [], error: null });
    remove.mockResolvedValue({ error: { message: 'new row violates row-level security policy for table "band_members"', code: '42501' } });
    render(<BandMembersView onClose={() => {}} />);
    await askRemove();
    const removeButton = await screen.findByRole('button', { name: 'Remove' });
    await act(async () => {
      fireEvent.click(removeButton);
    });
    expect(await screen.findByText(/is still in the band\. Not removed\. Only band admins can do this\./)).toBeTruthy();
    expect(screen.queryByText(/row-level security/)).toBeNull();
  });
});
