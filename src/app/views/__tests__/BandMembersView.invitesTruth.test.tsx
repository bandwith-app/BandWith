import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act, waitFor } from '@testing-library/react';

/**
 * Dec 20 feedback, block 5 H3, Band members:
 * 199 the invite sheet says "sent" only when the email went;
 * 208 every invite starts as Member;
 * 209 the sheet stays open for the next person;
 * 210 the code shown is the person's just invited, never the one before;
 * 214 a member who joins while the list is open appears ("just joined");
 * 216 alone in the band: Delete band, with the band's name typed.
 */
type Row = { id: string; user_id: string; band_id: string; role: 'admin' | 'member'; is_active: boolean; instrument: string; profile: { id: string; full_name: string; email: string } };
const me: Row = { id: 'm1', user_id: 'me', band_id: 'b1', role: 'admin', is_active: true, instrument: 'Vocals', profile: { id: 'me', full_name: 'Leo M.', email: 'leo@example.com' } };
const sam: Row = { id: 'm2', user_id: 'sam', band_id: 'b1', role: 'member', is_active: true, instrument: 'Bass', profile: { id: 'sam', full_name: 'Sam Lee', email: 'sam@example.com' } };
const nina: Row = { id: 'm3', user_id: 'nina', band_id: 'b1', role: 'member', is_active: true, instrument: 'Drums', profile: { id: 'nina', full_name: 'Nina Diaz', email: 'nina@example.com' } };

const ctx = vi.hoisted(() => ({ roster: [] as Array<{ user_id: string; role: string; is_active: boolean }>, server: [] as unknown[] }));
const band = () => ({ id: 'b1', name: 'Velvet Static', members: ctx.roster });
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    selectedBand: band(),
    bands: [band()],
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
/** A server without the band's link (349): the email sheet by itself; the link has InviteBandSheet.test.tsx. */
vi.mock('@/lib/services/bandLink', async (orig) => ({ ...(await orig<object>()), getBandLink: async () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const svc = vi.hoisted(() => ({
  getBandMembers: vi.fn(),
  deleteBand: vi.fn(async () => ({ error: null })),
  searchUsers: vi.fn(async () => ({ data: [] as unknown[], error: null })),
  inviteToBand: vi.fn(),
}));
vi.mock('@/lib/services/bands', () => ({
  getBandMembers: svc.getBandMembers,
  deleteBand: svc.deleteBand,
  removeMember: vi.fn(),
  updateMemberRole: vi.fn(),
  updateMemberBandDetails: vi.fn(),
  searchUsers: svc.searchUsers,
}));
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/invitations')>()),
  inviteToBand: svc.inviteToBand,
}));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null }));
vi.mock('@/app/components/band/DeputiesSection', () => ({ DeputiesSection: () => null }));
vi.mock('@/app/components/band/PendingInvitesSection', () => ({ PendingInvitesSection: () => null }));
vi.mock('@/app/components/band/JoinRequestsSection', () => ({ JoinRequestsSection: () => null }));
vi.mock('@/app/components/band/MemberDetail', () => ({ MemberDetail: () => null }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { BandMembersView } from '../BandMembersView';
import { requestDeleteBandSheet } from '@/app/components/notifications/InviteNoticeActions';
import { registerUnsavedGuard, runGuarded } from '@/lib/unsavedGuard';
import { AlreadyInBandError } from '@/lib/services/invitations';

const setRoster = (rows: Row[]) => {
  ctx.server = rows;
  ctx.roster = rows.map((r) => ({ user_id: r.user_id, role: r.role, is_active: r.is_active }));
};

beforeEach(() => {
  setRoster([me, sam]);
  svc.getBandMembers.mockReset().mockImplementation(async () => ({ data: ctx.server, error: null }));
  svc.inviteToBand.mockReset();
  svc.searchUsers.mockReset().mockResolvedValue({ data: [], error: null });
  svc.deleteBand.mockClear();
});
afterEach(cleanup);

const openSheet = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /invite the band/i }));
};
const type = async (value: string) => {
  fireEvent.change(screen.getByPlaceholderText('Name or email address…'), { target: { value } });
  await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
};

describe('Band members: invites say what happened (H3)', () => {
  it('208: closed after picking Admin, the next invite starts as Member', async () => {
    render(<BandMembersView onClose={() => {}} />);
    await openSheet();
    fireEvent.click(screen.getByRole('button', { name: /^Admin/ }));
    expect(screen.getByRole('button', { name: /^Admin/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await openSheet();
    expect(screen.getByRole('button', { name: /^Member/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it('208 (review M1): after a send as Admin the open sheet is back on Member, and the next invite goes as Member', async () => {
    svc.inviteToBand.mockResolvedValue({ kind: 'invited', token: 'tok', inviteUrl: null, emailSent: true });
    render(<BandMembersView onClose={() => {}} />);
    await openSheet();
    fireEvent.click(screen.getByRole('button', { name: /^Admin/ }));
    await type('marta@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite marta@example.com' }));
    await waitFor(() => expect(svc.inviteToBand).toHaveBeenCalledTimes(1));
    expect(svc.inviteToBand.mock.calls[0][0].role).toBe('admin');
    await waitFor(() => expect(screen.getByRole('button', { name: /^Member/ }).getAttribute('aria-pressed')).toBe('true'));
    await type('jonah@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite jonah@example.com' }));
    await waitFor(() => expect(svc.inviteToBand).toHaveBeenCalledTimes(2));
    expect(svc.inviteToBand.mock.calls[1][0].role).toBe('member');
  }, 15_000);

  it('a refused invite never shows the server text (review L1, Rule 6)', async () => {
    svc.inviteToBand.mockRejectedValue(new Error('Edge Function returned a non-2xx status code'));
    render(<BandMembersView onClose={() => {}} />);
    await openSheet();
    await type('ana@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite ana@example.com' }));
    expect(await screen.findByText('We couldn’t send the invite. Try again.')).toBeTruthy();
    expect(screen.queryByText(/non-2xx/)).toBeNull();
  });

  // Re-review N1: invite-member's refusals are worded, in the shapes inviteToBand throws
  // (AlreadyInBandError, or a plain {message, status, code, hint}).
  it.each([
    ['already in the band', new AlreadyInBandError(), 'ana@example.com is already in this band'],
    ['not an admin (403)', { message: 'Forbidden', status: 403 }, 'We couldn’t send the invite. Only band admins can do this.'],
    [
      'the caller’s account being deleted (409)',
      { message: 'Your account is being deleted.', status: 409, code: 'account_being_deleted', hint: 'account_being_deleted' },
      'We couldn’t send the invite. Your account is being deleted.',
    ],
  ])('an invite refused: %s says why', async (_why, refusal, message) => {
    svc.inviteToBand.mockRejectedValue(refusal);
    render(<BandMembersView onClose={() => {}} />);
    await openSheet();
    await type('ana@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite ana@example.com' }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^See / })).toBeNull();
  });

  // 207: someone on the list: their name and the way to their page.
  it('an invite for a member says who, with "See Sam"', async () => {
    svc.inviteToBand.mockRejectedValue(new AlreadyInBandError());
    render(<BandMembersView onClose={() => {}} />);
    await screen.findByText('Sam Lee');
    await openSheet();
    await type('sam@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite sam@example.com' }));
    expect(await screen.findByText('Sam Lee is already in this band')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'See Sam' })).toBeTruthy();
  });

  // Re-review N4: a second invite within 10 minutes: the first email went.
  it('an email sent minutes ago says so, not "Email not sent"', async () => {
    svc.inviteToBand.mockResolvedValue({ kind: 'invited', token: 'tok-ana', inviteUrl: 'https://app.bandwith.fun/?invite=tok-ana', emailSent: false, emailRecent: true });
    render(<BandMembersView onClose={() => {}} />);
    await openSheet();
    await type('ana@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite ana@example.com' }));
    expect(await screen.findByText('Email already sent to ana@example.com a few minutes ago.')).toBeTruthy();
    expect(screen.queryByText(/Email not sent/)).toBeNull();
  });

  it('216 from Settings: asked to delete the band, Members opens the Delete sheet', async () => {
    setRoster([me]);
    requestDeleteBandSheet('b1');
    render(<BandMembersView onClose={() => {}} />);
    expect(await screen.findByText('Delete Velvet Static?')).toBeTruthy();
  });

  // Re-review N2: the request is for one band and for the next Band members only.
  it('a Delete request for another band opens nothing', async () => {
    setRoster([me]);
    requestDeleteBandSheet('b2');
    render(<BandMembersView onClose={() => {}} />);
    await screen.findByRole('button', { name: /^Actions for/ });
    expect(screen.queryByText('Delete Velvet Static?')).toBeNull();
  });

  it('a Delete request that found two members is gone the next time', async () => {
    requestDeleteBandSheet('b1');
    const first = render(<BandMembersView onClose={() => {}} />);
    await screen.findByText('Sam Lee');
    first.unmount();
    setRoster([me]);
    render(<BandMembersView onClose={() => {}} />);
    await screen.findByRole('button', { name: /^Actions for/ });
    expect(screen.queryByText('Delete Velvet Static?')).toBeNull();
  });

  it('a Delete request left waiting (the leave was cancelled) lapses', async () => {
    setRoster([me]);
    requestDeleteBandSheet('b1');
    const off = registerUnsavedGuard((_proceed, cancel) => {
      cancel();
      return true;
    });
    runGuarded(() => {});
    off();
    render(<BandMembersView onClose={() => {}} />);
    await screen.findByRole('button', { name: /^Actions for/ });
    expect(screen.queryByText('Delete Velvet Static?')).toBeNull();
  });

  it('199: the email did not go, so the sheet says so and keeps the code to share', async () => {
    svc.inviteToBand.mockResolvedValue({ kind: 'invited', token: 'tok-ana', inviteUrl: 'https://app.bandwith.fun/?invite=tok-ana', emailSent: false });
    render(<BandMembersView onClose={() => {}} />);
    await openSheet();
    await type('ana@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite ana@example.com' }));
    expect(await screen.findByText('Email not sent to ana@example.com. Share the invite so they can join.')).toBeTruthy();
    expect(screen.queryByText(/Invite emailed/)).toBeNull();
    expect(screen.getByText('tok-ana')).toBeTruthy();
  });

  it('209 + 210: after an invite the sheet stays open, the field is empty, and the code is the new person’s or none', async () => {
    svc.inviteToBand
      .mockResolvedValueOnce({ kind: 'invited', token: 'tok-ana', inviteUrl: 'https://app.bandwith.fun/?invite=tok-ana', emailSent: true })
      .mockResolvedValueOnce({ kind: 'existing_user', token: 'tok-nina', inviteUrl: 'https://app.bandwith.fun/?invite=tok-nina', emailSent: true });
    render(<BandMembersView onClose={() => {}} />);
    await openSheet();
    await type('ana@example.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite ana@example.com' }));
    await screen.findByText('tok-ana');
    expect(screen.getByText('Invite code · ana@example.com')).toBeTruthy();
    expect((screen.getByPlaceholderText('Name or email address…') as HTMLInputElement).value).toBe('');

    svc.searchUsers.mockResolvedValue({ data: [{ id: 'nina', full_name: 'Nina Diaz', email: 'nina@example.com' }], error: null });
    await type('Nina');
    fireEvent.click(await screen.findByRole('button', { name: 'Invite Nina Diaz' }));
    await screen.findByText('Invite sent to Nina Diaz, in the app and by email.');
    // 210: Ana's code is gone (Nina's email went: nothing to share).
    expect(screen.queryByText('tok-ana')).toBeNull();
    // 209: still open after the old 2.5 s auto-close.
    await act(async () => { await new Promise((r) => setTimeout(r, 2700)); });
    expect(screen.getByText('Invite sent to Nina Diaz, in the app and by email.')).toBeTruthy();
    expect(screen.getByPlaceholderText('Name or email address…')).toBeTruthy();
  }, 10_000);

  it('214: someone who joins while the list is open shows up, marked just joined', async () => {
    const { rerender } = render(<BandMembersView onClose={() => {}} />);
    await screen.findByText('Sam Lee');
    expect(screen.queryByText('Nina Diaz')).toBeNull();
    // The band context reloaded the roster (member_joined notice).
    setRoster([me, sam, nina]);
    rerender(<BandMembersView onClose={() => {}} />);
    expect(await screen.findByText('Nina Diaz')).toBeTruthy();
    expect(screen.getByText(/just joined/)).toBeTruthy();
    // Narrow screens wrap the line instead of cutting it (hub review of the 214 screens).
    expect(screen.getByText(/just joined/).className).not.toMatch(/\btruncate\b/);
    // The Invite button's band sits above the rows' "…" buttons (z-10), so nothing shows through.
    const cta = screen.getAllByRole('button', { name: 'Invite the band' }).map((b) => b.closest('.bw-sticky-cta')).find(Boolean);
    expect(cta?.className).toMatch(/\bz-20\b/);
  });

  it('216: alone in the band, leaving is Delete band, after typing its name', async () => {
    setRoster([me]);
    render(<BandMembersView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Actions for/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete band' }));
    expect(await screen.findByText('Delete Velvet Static?')).toBeTruthy();
    expect(screen.queryByText("You're the only admin. Make someone else admin before you leave.")).toBeNull();
    const dels = screen.getAllByRole('button', { name: 'Delete band' });
    const del = dels[dels.length - 1];
    expect((del as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Type the band’s name'), { target: { value: 'velvet static' } });
    expect((del as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(del);
    await waitFor(() => expect(svc.deleteBand).toHaveBeenCalledWith('b1'));
  });
});
