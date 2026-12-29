import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

/**
 * Walk 12-27 H2, H8, H9, H11 (Band members). Made-up band and people (New York area).
 * The viewer is Leo (admin); `admins` says who else is.
 */
const band = { id: 'b1', name: 'The Hudson Line' };
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: band, bands: [band], loading: false, error: null, isAdmin: true, refreshBands: vi.fn(async () => {}), refreshMembers: vi.fn() }),
  useOptionalBand: () => undefined,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, profile: { id: 'me', full_name: 'Leo M.' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const roster = vi.hoisted(() => ({ admins: ['me', 'u-marta'] as string[] }));
const setRole = vi.fn();
vi.mock('@/lib/services/bands', () => ({
  getBandMembers: vi.fn(async () => ({
    data: [['me', 'Leo M.'], ['u-jonah', 'Jonah R.'], ['u-marta', 'Marta C.']].map(([id, name]) => ({
      id: `m-${id}`, user_id: id, band_id: 'b1', role: roster.admins.includes(id) ? 'admin' : 'member', is_active: true, instrument: 'Bass', profile: { id, full_name: name, email: null },
    })),
    error: null,
  })),
  removeMember: vi.fn(async () => ({ error: null })),
  updateMemberRole: (...a: unknown[]) => setRole(...a),
  updateMemberBandDetails: vi.fn(),
  searchUsers: vi.fn(async () => ({ data: [], error: null })),
}));
const money = vi.hoisted(() => ({ owed: null as string | null }));
vi.mock('@/lib/openMoney', () => ({ standingIn: vi.fn(async () => ({ owed: money.owed, played: true })), bandOpen: vi.fn(async () => ({ unpaid: false, dates: 0 })) }));
vi.mock('@/lib/services/lineupSpots', () => ({
  listMemberGigsToCome: vi.fn(async () => ({
    data: [
      { eventId: 'e1', title: 'Club night', date: '2027-01-15', role: 'Bass', status: 'confirmed' },
      { eventId: 'e2', title: 'Rooftop Session', date: '2027-01-23', role: 'Bass', status: 'pending' },
    ],
    error: null,
  })),
}));
vi.mock('@/app/components/band/DeputiesSection', () => ({ DeputiesSection: () => null }));
vi.mock('@/app/components/band/PendingInvitesSection', () => ({ PendingInvitesSection: () => null }));
vi.mock('@/app/components/band/JoinRequestsSection', () => ({ JoinRequestsSection: () => null }));
vi.mock('@/app/components/band/MemberDetail', () => ({
  MemberDetail: ({ member, onLeave }: { member: { user_id: string }; onLeave?: () => void }) =>
    member.user_id === 'me' && onLeave ? <button onClick={onLeave}>Leave band from my page</button> : null,
}));
vi.mock('@/app/components/band/HandOverSheet', () => ({
  HandOverSheet: ({ open, onDone }: { open: boolean; onDone: (c: { userId: string; name: string }) => void }) =>
    open ? <button onClick={() => onDone({ userId: 'u-jonah', name: 'Jonah R.' })}>Hand it to Jonah</button> : null,
}));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { APP_TOAST_EVENT } from '@/lib/appToast';
import * as spotlight from '@/lib/spotlight';
import { BandMembersView } from '../BandMembersView';

beforeEach(() => {
  setRole.mockReset().mockResolvedValue({ error: null });
  roster.admins = ['me', 'u-marta'];
  money.owed = null;
});
afterEach(cleanup);

const openMine = async () => {
  fireEvent.click((await screen.findAllByText(/Leo M\./))[0]);
  fireEvent.click(await screen.findByRole('button', { name: 'Leave band from my page' }));
};
const actions = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));

describe('walk: Band members', () => {
  it('H2: the leave sheet says what is still owed, the dates said yes to, and that the band is told', async () => {
    money.owed = '$300';
    render(<BandMembersView onClose={() => {}} />);
    await openMine();
    expect(await screen.findByText('The Hudson Line still owes you $300. It stays in My money, for you only.')).toBeTruthy();
    const dates = screen.getByRole('list', { name: 'Dates you said yes to' });
    expect(within(dates).getByText('Club night')).toBeTruthy();
    expect(within(dates).queryByText('Rooftop Session')).toBeNull();
    // Second walk C2: what WILL happen. "The band is told." is what a toast says after it did.
    expect(screen.getByText('The band will be told.')).toBeTruthy();
  });

  it('second walk C3: after leaving, one line says it happened, with the band’s name', async () => {
    const said: string[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener(APP_TOAST_EVENT, hear);
    const onClose = vi.fn();
    render(<BandMembersView onClose={onClose} />);
    await openMine();
    await screen.findByRole('list', { name: 'Dates you said yes to' });
    await act(async () => { fireEvent.click((await screen.findAllByRole('button', { name: 'Leave band' })).slice(-1)[0]); });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(said).toEqual(['You left The Hudson Line.']);
    window.removeEventListener(APP_TOAST_EVENT, hear);
  });

  it('H8: making an admin asks once, saying what it opens; unmaking too', async () => {
    render(<BandMembersView onClose={() => {}} />);
    await actions('Jonah R.');
    fireEvent.click(await screen.findByRole('button', { name: /Make admin/ }));
    expect(await screen.findByText('An admin edits everything in the band and sees clients and money.')).toBeTruthy();
    expect(setRole).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Make admin' }).slice(-1)[0]); });
    expect(setRole).toHaveBeenCalledTimes(1);
    cleanup();
    setRole.mockClear();
    render(<BandMembersView onClose={() => {}} />);
    await actions('Marta C.');
    fireEvent.click(await screen.findByRole('button', { name: /Make member/ }));
    expect(await screen.findByText('Make Marta C. a member?')).toBeTruthy();
    expect(setRole).not.toHaveBeenCalled();
  });

  it('H9: the remove sheet says what the band still owes them', async () => {
    money.owed = '$250';
    render(<BandMembersView onClose={() => {}} />);
    await actions('Jonah R.');
    fireEvent.click(await screen.findByRole('button', { name: /Remove from band/ }));
    expect(await screen.findByText('You still owe Jonah R. $250. It stays in Money.')).toBeTruthy();
  });

  it('second walk H5: "Find a sub" opens the gig on its subs, and the list of gigs is there on coming back', async () => {
    const opened = vi.fn();
    const askedSpot = vi.spyOn(spotlight, 'askSpot');
    const view = render(<BandMembersView onClose={() => {}} onOpenEvent={opened} />);
    await actions('Jonah R.');
    fireEvent.click(await screen.findByRole('button', { name: /Remove from band/ }));
    await act(async () => new Promise((r) => setTimeout(r, 1500)));
    const go = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Remove');
    if (!go) throw new Error('## ' + document.body.textContent?.slice(-600));
    await act(async () => { fireEvent.click(go); });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Find a sub' }))[0]);
    expect(opened).toHaveBeenCalledWith('e1');
    view.rerender(<BandMembersView onClose={() => {}} onOpenEvent={opened} covered />);
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Gigs that need a sub' })).toBeNull());
    view.rerender(<BandMembersView onClose={() => {}} onOpenEvent={opened} />);
    expect(await screen.findByRole('list', { name: 'Gigs that need a sub' })).toBeTruthy();
    expect(askedSpot).toHaveBeenCalledWith({ kind: 'lineup', id: 'u-jonah', parts: ['find-sub'] }, { scope: 'e1' });
  }, 30_000);

  it('H11: handed over is said as done, with Leave band right there', async () => {
    roster.admins = ['me'];
    render(<BandMembersView onClose={() => {}} />);
    await openMine();
    fireEvent.click(await screen.findByRole('button', { name: 'Hand it to Jonah' }));
    const said = await screen.findByText('Jonah R. is now the admin.');
    expect(said.closest('[role="status"]')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(said.closest('[role="status"]') as HTMLElement).getByRole('button', { name: 'Leave band' })).toBeTruthy();
    await waitFor(() => {});
  });
});
