/**
 * Dec 20 feedback, block 5 H3: the invite notices.
 * 202 Decline on the invite card asks first (the admin is told);
 * 205 an invite for another email: ask to join with this email;
 * 206 "Sam wants to join" in the inbox: Approve / Decline / Decide later;
 * 291 "Ana declined": Invite someone else, Send again.
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({
  pending: vi.fn(),
  decline: vi.fn(),
  accept: vi.fn(),
  preview: vi.fn(),
  askToJoin: vi.fn(),
  decide: vi.fn(),
  invite: vi.fn(),
  state: vi.fn(),
  undecline: vi.fn(),
  asked: vi.fn(),
  people: vi.fn(),
  status: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/invitations')>()),
  getMyPendingInvitations: svc.pending,
  declineInvitation: svc.decline,
  acceptInvitation: svc.accept,
  previewInvitation: svc.preview,
  requestJoinWithInvite: svc.askToJoin,
  decideJoinRequest: svc.decide,
  inviteToBand: svc.invite,
  invitationState: svc.state,
  undeclineInvitation: svc.undecline,
  askedToJoin: svc.asked,
  joinRequestStatus: svc.status,
}));
const band = vi.hoisted(() => ({ selected: null as null | { id: string } }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => (band.selected ? { selectedBand: band.selected, bands: [band.selected] } : undefined) }));
vi.mock('@/lib/services/bandLink', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bandLink')>()),
  joinRequestPeople: svc.people,
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', email: 'leo.work@example.com' }, profile: { id: 'me', full_name: 'Leo M.' }, refreshProfile: vi.fn() }),
}));

import { PendingInvitesPrompt } from '../PendingInvitesPrompt';
import InviteLinkNotice from '../InviteLinkNotice';
import { InviteNoticeActions } from '../InviteNoticeActions';
import { AlreadyInBandError, InviteError } from '@/lib/services/invitations';

beforeEach(() => {
  for (const f of Object.values(svc)) f.mockReset();
  svc.asked.mockResolvedValue(false);
  svc.people.mockResolvedValue(new Map());
  svc.status.mockResolvedValue('pending');
  sessionStorage.clear();
});
afterEach(cleanup);

describe('202: Decline asks first', () => {
  it('the first tap asks, Keep the invite keeps it, the second Decline declines', async () => {
    svc.pending.mockResolvedValue([
      { id: 'inv-1', bandId: 'b1', bandName: 'Velvet Static', bandLogoUrl: null, inviterName: 'Leo M.', memberCount: 3, role: 'member' },
    ]);
    svc.decline.mockResolvedValue(undefined);
    render(<PendingInvitesPrompt userId="me" onJoined={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    expect(svc.decline).not.toHaveBeenCalled();
    expect(screen.getByText('Decline Velvet Static? Leo M. will know. To join later you need a new invite.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep the invite' }));
    expect(screen.getByRole('button', { name: 'Join' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decline invite' }));
    await waitFor(() => expect(svc.decline).toHaveBeenCalledWith('inv-1'));
  });
});

describe('205: an invite for another email', () => {
  it('offers to ask to join with this email, and says the request went', async () => {
    svc.preview.mockResolvedValue({ email: 'leo@example.com', band: { name: 'Velvet Static' } });
    svc.askToJoin.mockResolvedValue({ status: 'pending', requestId: 'r1', bandId: 'b1' });
    render(<InviteLinkNotice token="tok-1" onDone={() => {}} onSignOut={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join with this email' }));
    await waitFor(() => expect(svc.askToJoin).toHaveBeenCalledWith('tok-1'));
    expect(await screen.findByText('Request sent to Velvet Static')).toBeTruthy();
    expect(screen.getByText('An admin of Velvet Static approves it. You’ll get a notification.')).toBeTruthy();
  });

  // Third walk P3: the same link again, after asking.
  it('the request still waits: says so, with nothing to ask again', async () => {
    svc.preview.mockResolvedValue({ id: 'inv-1', email: 'leo@example.com', band: { name: 'Velvet Static' } });
    svc.asked.mockResolvedValue(true);
    render(<InviteLinkNotice token="tok-1" onDone={() => {}} onSignOut={() => {}} />);
    expect(await screen.findByText('Request sent, waiting for Velvet Static')).toBeTruthy();
    expect(svc.asked).toHaveBeenCalledWith('inv-1', 'me');
    expect(screen.queryByRole('button', { name: 'Ask to join with this email' })).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Close']);
  });

  it('no request of mine, or it can’t be read: asks, as before', async () => {
    svc.preview.mockResolvedValue({ id: 'inv-1', email: 'leo@example.com', band: { name: 'Velvet Static' } });
    svc.asked.mockResolvedValue(false);
    render(<InviteLinkNotice token="tok-1" onDone={() => {}} onSignOut={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Ask to join with this email' })).toBeTruthy();
  });

  it('an invite that can’t be opened has one Close', async () => {
    svc.preview.mockResolvedValue(null);
    render(<InviteLinkNotice token="tok-1" onDone={() => {}} onSignOut={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('keeps Sign out for opening it with the right email', async () => {
    svc.preview.mockResolvedValue({ email: 'leo@example.com', band: { name: 'Velvet Static' } });
    const onSignOut = vi.fn();
    render(<InviteLinkNotice token="tok-1" onDone={() => {}} onSignOut={onSignOut} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });
});

// Second walk, 2-A1: Accept tapped signed out, then Google (the page loads again) with an account that has a band.
describe('accepted before signing in', () => {
  const kept = (over: object) => localStorage.setItem('bw_invite', JSON.stringify({ token: 'tok-1', at: Date.now(), ...over }));
  const mine = () => svc.preview.mockResolvedValue({ email: 'Leo.Work@example.com', band: { name: 'Velvet Static' } });
  const show = () => {
    const on = { onDone: vi.fn(), onJoined: vi.fn() };
    const refresh = vi.fn();
    window.addEventListener('bw:refresh-invites', refresh, { once: true });
    render(<InviteLinkNotice token="tok-1" opened={false} onSignOut={() => {}} {...on} />);
    return { ...on, refresh };
  };
  afterEach(() => localStorage.removeItem('bw_invite'));

  it('joins, without asking again', async () => {
    kept({ accepted: true });
    mine();
    svc.accept.mockResolvedValue('b1');
    const on = show();
    await waitFor(() => expect(on.onJoined).toHaveBeenCalledWith('b1'));
    expect(svc.accept).toHaveBeenCalledWith({ token: 'tok-1' });
    expect(on.onDone).toHaveBeenCalled();
    expect(on.refresh).not.toHaveBeenCalled();
  });

  it('it didn’t work: the card with Join, which says why', async () => {
    kept({ accepted: true });
    mine();
    svc.accept.mockRejectedValue(new InviteError('network'));
    const on = show();
    await waitFor(() => expect(on.refresh).toHaveBeenCalled());
    expect(on.onJoined).not.toHaveBeenCalled();
  });

  it('only opened: the card asks', async () => {
    kept({});
    mine();
    const on = show();
    await waitFor(() => expect(on.refresh).toHaveBeenCalled());
    expect(svc.accept).not.toHaveBeenCalled();
  });
});

describe('a link that no longer opens, signed in', () => {
  const was = (state: string, over: object = {}) => {
    svc.preview.mockRejectedValue(new InviteError('invite_not_found'));
    svc.state.mockResolvedValue({ state, bandName: 'Velvet Static', bandId: null, canUndo: false, ...over });
  };

  // Last walk Y2: an old link switched band under the person and closed the page they had open.
  it('used by me: nothing changes by itself; "Open {band}" opens it, never "not valid"', async () => {
    was('member', { bandId: 'b1' });
    const onOpenBand = vi.fn();
    const onDone = vi.fn();
    render(<InviteLinkNotice token="tok-1" onDone={onDone} onOpenBand={onOpenBand} onSignOut={() => {}} />);
    expect(await screen.findByText('You’re already in Velvet Static')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(onOpenBand).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(screen.queryByText(/isn’t valid/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open Velvet Static' }));
    expect(onOpenBand).toHaveBeenCalledWith('b1');
    expect(onDone).toHaveBeenCalled();
  });

  it('used by me, in that band already: Close only', async () => {
    band.selected = { id: 'b1' };
    was('member', { bandId: 'b1' });
    render(<InviteLinkNotice token="tok-1" onDone={() => {}} onOpenBand={vi.fn()} onSignOut={() => {}} />);
    expect(await screen.findByText('You’re already in Velvet Static')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open Velvet Static' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    band.selected = null;
  });

  it('used by somebody else: says used', async () => {
    was('accepted');
    render(<InviteLinkNotice token="tok-1" onDone={() => {}} onSignOut={() => {}} />);
    expect(await screen.findByText('It was already used. Ask your band admin for a new one.')).toBeTruthy();
  });

  it('declined: it can be opened again', async () => {
    was('declined', { canUndo: true });
    svc.undecline.mockResolvedValue(undefined);
    const onDone = vi.fn();
    render(<InviteLinkNotice token="tok-1" onDone={onDone} onSignOut={() => {}} />);
    const again = await screen.findByRole('button', { name: 'Open it again' });
    svc.preview.mockResolvedValue({ email: 'leo.work@example.com', band: { name: 'Velvet Static' } });
    fireEvent.click(again);
    await waitFor(() => expect(svc.undecline).toHaveBeenCalledWith('tok-1'));
    // Mine: the invite card has it now.
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('kept from before and not good any more: not a word', async () => {
    was('expired');
    const onDone = vi.fn();
    render(<InviteLinkNotice token="tok-1" opened={false} onDone={onDone} onSignOut={() => {}} />);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

const joinRequest = {
  id: 'n1', type: 'system', band_id: 'b1',
  data: { kind: 'join_request', request_id: 'r1', name: 'Sam Lee', email: 'sam.work@example.com', band_name: 'Velvet Static' },
};
const declined = {
  id: 'n2', type: 'system', band_id: 'b1',
  data: { kind: 'invite_declined', invitation_id: 'inv-9', band_id: 'b1', band_name: 'Velvet Static', name: 'Ana Ruiz' },
};

describe('206: a join request answered from its inbox page', () => {
  it('Approve approves it and says so', async () => {
    svc.decide.mockResolvedValue('approved');
    render(<InviteNoticeActions notification={joinRequest} onLater={() => {}} laterLabel="Back to list" />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(svc.decide).toHaveBeenCalledWith('r1', true));
    expect(await screen.findByText('Sam Lee joined Velvet Static')).toBeTruthy();
  });

  it('Decide later leaves it undecided', () => {
    const later = vi.fn();
    render(<InviteNoticeActions notification={joinRequest} onLater={later} laterLabel="Back to list" />);
    fireEvent.click(screen.getByRole('button', { name: 'Decide later' }));
    expect(later).toHaveBeenCalled();
    expect(svc.decide).not.toHaveBeenCalled();
  });
});

describe('291: a declined invite offers the next step', () => {
  it('Send again renews it by its id and says whether the email went', async () => {
    svc.invite.mockResolvedValue({ kind: 'invited', token: 't', inviteUrl: null, emailSent: true });
    render(<InviteNoticeActions notification={declined} onLater={() => {}} laterLabel="Back to list" />);
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    // Review L3: no role (the server keeps the invite's own), and the admin's name for the email.
    await waitFor(() => expect(svc.invite).toHaveBeenCalledWith({ bandId: 'b1', invitationId: 'inv-9', inviterName: 'Leo M.' }));
    expect(await screen.findByText('Invite sent again to Ana Ruiz.')).toBeTruthy();
  });

  it('an email sent minutes ago says so (re-review N4)', async () => {
    svc.invite.mockResolvedValue({ kind: 'invited', token: 't', inviteUrl: null, emailSent: false, emailRecent: true });
    render(<InviteNoticeActions notification={declined} onLater={() => {}} laterLabel="Back to list" />);
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText('Email already sent to Ana Ruiz a few minutes ago.')).toBeTruthy();
    expect(screen.queryByText(/Email not sent/)).toBeNull();
  });

  it('an invite cancelled meanwhile says so (review L3)', async () => {
    svc.invite.mockRejectedValue(Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: { status: 404 } }));
    render(<InviteNoticeActions notification={declined} onLater={() => {}} laterLabel="Back to list" />);
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText('This invite was canceled. Invite them again from Members.')).toBeTruthy();
  });

  // Review L1: "Try again" can never work for someone who joined meanwhile.
  it('Send again for someone already in the band says so, with no retry', async () => {
    svc.invite.mockRejectedValue(new AlreadyInBandError());
    render(<InviteNoticeActions notification={declined} onLater={() => {}} laterLabel="Back to list" />);
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText('Ana Ruiz is already in this band')).toBeTruthy();
    expect(screen.queryByText(/Try again/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to list' })).toBeTruthy();
  });

  it('Invite someone else opens Members with its Invite sheet', () => {
    const open = vi.fn();
    render(<InviteNoticeActions notification={declined} onLater={() => {}} laterLabel="Back to list" onOpenMembers={open} />);
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone else' }));
    expect(open).toHaveBeenCalled();
    expect(sessionStorage.getItem('bw:members-open-invite')).toBe('1');
  });
});

describe('349: nobody comes back unseen', () => {
  it('the notification says that an admin removed them, next to Approve', async () => {
    svc.people.mockResolvedValue(new Map([['r1', { name: 'Sam Lee', instrument: 'Bass', byLink: true, wasHere: 'removed' }]]));
    render(<InviteNoticeActions notification={joinRequest} onLater={() => {}} laterLabel="Close" />);
    expect(await screen.findByText('An admin removed them from this band before.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(svc.people).toHaveBeenCalledWith(['r1']);
  });
});

describe('368: a request that closed by itself (the person got in another way, or was taken out)', () => {
  const notice = { id: 'n-9', type: 'system', data: { kind: 'join_request', request_id: 'r-9', name: 'Sam', band_name: 'Velvet Static' } };
  const said = 'This request closed by itself. Nothing was changed.';
  it('the card says so on opening, with nothing to answer', async () => {
    svc.people.mockResolvedValue(new Map([['r-9', { name: 'Sam', instrument: null, byLink: true, wasHere: null, closed: true }]]));
    render(<InviteNoticeActions notification={notice} onLater={() => {}} laterLabel="Back" />);
    expect(await screen.findByText(said)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
  it('closed while the card was open: the tap says so, never “joined”', async () => {
    svc.decide.mockResolvedValue('closed');
    render(<InviteNoticeActions notification={notice} onLater={() => {}} laterLabel="Back" />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(said)).toBeTruthy();
    expect(document.body.textContent).not.toContain('joined');
  });
});

describe('fourth walk: a request answered already, on Home or by another admin', () => {
  it.each([['declined', 'Request from Sam Lee declined'], ['approved', 'Sam Lee joined Velvet Static'], ['member', 'Sam Lee joined Velvet Static'], ['cancelled', 'Request withdrawn']])('%s: its notice says so, with nothing to answer', async (status, said) => {
    svc.status.mockResolvedValue(status);
    render(<InviteNoticeActions notification={joinRequest} onLater={() => {}} laterLabel="Back" />);
    expect(await screen.findByText(said)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
  });
  it('answered on Home while the notice is open beside it', async () => {
    render(<InviteNoticeActions notification={joinRequest} onLater={() => {}} laterLabel="Back" />);
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeTruthy();
    svc.status.mockResolvedValue('declined');
    window.dispatchEvent(new Event('bw:refresh-invites'));
    expect(await screen.findByText('Request from Sam Lee declined')).toBeTruthy();
  });
});
