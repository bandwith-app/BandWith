/**
 * Band invitation helpers: invite code / link parsing and RPC error mapping.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRpc = vi.fn();
const mockInvoke = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args?: unknown) => mockRpc(fn, args),
    functions: { invoke: (name: string, opts: unknown) => mockInvoke(name, opts) },
  },
}));

vi.mock('../email', () => ({
  sendOnboardingInviteEmail: vi.fn(async () => ({ success: true, error: null })),
}));

import {
  parseInviteCode,
  inviteTokenFromUrl,
  previewInvitation,
  acceptInvitation,
  inviteToBand,
  InviteError,
} from '../invitations';
import { sendOnboardingInviteEmail } from '../email';

const TOKEN = '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c';

describe('parseInviteCode', () => {
  it('accepts a bare token, case-insensitively', () => {
    expect(parseInviteCode(TOKEN)).toBe(TOKEN);
    expect(parseInviteCode(`  ${TOKEN.toUpperCase()}  `)).toBe(TOKEN);
  });

  it('extracts the token from an invite link', () => {
    expect(parseInviteCode(`https://bandwith.app/?invite=${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteCode(`Join us! https://bandwith.app/?invite=${TOKEN} see you`)).toBe(TOKEN);
  });

  it('rejects things that are not a token', () => {
    expect(parseInviteCode('')).toBeNull();
    expect(parseInviteCode('ABC123')).toBeNull();
    expect(parseInviteCode('https://bandwith.app/?invite=nope')).toBeNull();
  });
});

describe('inviteTokenFromUrl', () => {
  it('reads ?invite= from web and native URLs', () => {
    expect(inviteTokenFromUrl(`https://bandwith.app/?invite=${TOKEN}`)).toBe(TOKEN);
    expect(inviteTokenFromUrl(`com.bandwith.app://invite?invite=${TOKEN}`)).toBe(TOKEN);
  });

  it('ignores URLs without a valid invite param', () => {
    expect(inviteTokenFromUrl('https://bandwith.app/')).toBeNull();
    expect(inviteTokenFromUrl('https://bandwith.app/?code=abc')).toBeNull();
    expect(inviteTokenFromUrl('not a url')).toBeNull();
  });
});

describe('previewInvitation', () => {
  beforeEach(() => mockRpc.mockReset());

  it('maps the RPC row to InviteData', async () => {
    mockRpc.mockResolvedValue({
      data: [{
        id: 'inv-1', band_id: 'band-1', email: 'a@b.co', role: 'member', status: 'pending',
        created_at: '2026-11-01T10:00:00Z', expires_at: '2026-11-08T10:00:00Z',
        band_name: 'The Lines', band_logo_url: null, band_description: null,
        member_count: '4', inviter_name: 'Sam',
      }],
      error: null,
    });
    const data = await previewInvitation(TOKEN);
    expect(mockRpc).toHaveBeenCalledWith('bw_preview_invitation', { p_token: TOKEN });
    expect(data.band.name).toBe('The Lines');
    expect(data.member_count).toBe(4);
    expect(data.inviter?.full_name).toBe('Sam');
  });

  it('throws invite_not_found when nothing matches', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    await expect(previewInvitation(TOKEN)).rejects.toMatchObject({ code: 'invite_not_found' });
  });
});

describe('acceptInvitation', () => {
  beforeEach(() => mockRpc.mockReset());

  it('accepts by token or by id', async () => {
    mockRpc.mockResolvedValue({ data: 'band-1', error: null });
    await expect(acceptInvitation({ token: TOKEN })).resolves.toBe('band-1');
    expect(mockRpc).toHaveBeenLastCalledWith('bw_accept_invitation', { p_token: TOKEN, p_invitation_id: null });
    await acceptInvitation({ invitationId: 'inv-1' });
    expect(mockRpc).toHaveBeenLastCalledWith('bw_accept_invitation', { p_token: null, p_invitation_id: 'inv-1' });
  });

  it('maps server errors to user-facing InviteErrors', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'invite_email_mismatch' } });
    const err = await acceptInvitation({ token: TOKEN }).catch((e) => e);
    expect(err).toBeInstanceOf(InviteError);
    expect(err.code).toBe('invite_email_mismatch');
    expect(err.message).toMatch(/different email/);

    mockRpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    await expect(acceptInvitation({ token: TOKEN })).rejects.toMatchObject({ code: 'network' });
  });

  // 342: a visitor is refused before the function answers "not_authenticated".
  it('the session ended meanwhile: asks to sign in, not to try again', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied for function bw_accept_invitation' } });
    await expect(acceptInvitation({ token: TOKEN })).rejects.toMatchObject({ code: 'not_authenticated' });
  });
});

describe('inviteToBand', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    vi.mocked(sendOnboardingInviteEmail).mockClear();
  });

  // Dec 20 feedback 201: an account gets the email too (send-email reads the
  // address from the invitation by its token).
  it('existing users get the in-app invite and the email', async () => {
    mockInvoke.mockResolvedValue({
      data: { success: true, userExists: true, token: TOKEN, inviteUrl: `https://bandwith.app/?invite=${TOKEN}`, bandName: 'The Lines' },
      error: null,
    });
    const result = await inviteToBand({ bandId: 'b', userId: 'u-1', inviterName: 'Sam' });
    expect(result).toMatchObject({ kind: 'existing_user', token: TOKEN, emailSent: true });
    expect(sendOnboardingInviteEmail).toHaveBeenCalledWith('b', '', 'The Lines', 'Sam', `https://bandwith.app/?invite=${TOKEN}`, 'Musician', TOKEN);
  });

  it('an older server (no token for an account): the app does not claim an email went', async () => {
    mockInvoke.mockResolvedValue({ data: { success: true, userExists: true }, error: null });
    await expect(inviteToBand({ bandId: 'b', email: 'x@y.co' })).resolves.toMatchObject({ kind: 'existing_user', emailSent: false });
    expect(sendOnboardingInviteEmail).not.toHaveBeenCalled();
  });

  // 199: the email refused (sent minutes ago, email off): not "sent".
  it('a refused email is emailSent false', async () => {
    mockInvoke.mockResolvedValue({
      data: { success: true, invited: true, token: TOKEN, inviteUrl: `https://bandwith.app/?invite=${TOKEN}`, bandName: 'The Lines' },
      error: null,
    });
    vi.mocked(sendOnboardingInviteEmail).mockResolvedValueOnce({ success: false, error: new Error('429') });
    await expect(inviteToBand({ bandId: 'b', email: 'x@y.co' })).resolves.toMatchObject({ kind: 'invited', emailSent: false });
  });

  // Review L2: send-email refuses a second email within 10 minutes (429): it did go, minutes ago.
  it('an email sent a few minutes ago is told apart from one that never went', async () => {
    mockInvoke.mockResolvedValue({
      data: { success: true, invited: true, token: TOKEN, inviteUrl: `https://bandwith.app/?invite=${TOKEN}`, bandName: 'The Lines' },
      error: null,
    });
    vi.mocked(sendOnboardingInviteEmail).mockResolvedValueOnce({ success: false, error: Object.assign(new Error('non-2xx'), { context: { status: 429 } }) });
    await expect(inviteToBand({ bandId: 'b', email: 'x@y.co' })).resolves.toMatchObject({ emailSent: false, emailRecent: true });
  });

  // Review L3: "Send again" by id keeps the invite's own role (the server reads it).
  it('renewing by id sends no role, so an Admin invite stays Admin', async () => {
    mockInvoke.mockResolvedValue({ data: { success: true, invited: true, token: TOKEN, inviteUrl: null, bandName: 'The Lines' }, error: null });
    await inviteToBand({ bandId: 'b', invitationId: 'inv-1' });
    expect((mockInvoke.mock.calls[0][1] as { body: { role?: string } }).body.role).toBeUndefined();
    mockInvoke.mockClear();
    await inviteToBand({ bandId: 'b', email: 'x@y.co' });
    expect((mockInvoke.mock.calls[0][1] as { body: { role?: string } }).body.role).toBe('member');
  });

  // 220: the name and instrument typed go with the invite.
  it('sends the invitee name and instrument, and says when they did not save', async () => {
    mockInvoke.mockResolvedValue({
      data: { success: true, invited: true, token: TOKEN, inviteUrl: null, bandName: 'The Lines', detailsSaved: false },
      error: null,
    });
    const result = await inviteToBand({ bandId: 'b', email: 'marta@example.com', inviteeName: ' Marta Cole ', inviteeInstrument: 'Drums' });
    expect(mockInvoke).toHaveBeenCalledWith('invite-member', {
      body: expect.objectContaining({ inviteeName: 'Marta Cole', inviteeInstrument: 'Drums' }),
    });
    expect(result).toMatchObject({ detailsSaved: false });
  });

  it('new users get the invite link by email', async () => {
    mockInvoke.mockResolvedValue({
      data: { success: true, invited: true, token: TOKEN, inviteUrl: `https://bandwith.app/?invite=${TOKEN}`, bandName: 'The Lines' },
      error: null,
    });
    const result = await inviteToBand({ bandId: 'b', email: 'x@y.co', inviterName: 'Sam' });
    expect(result).toMatchObject({ kind: 'invited', token: TOKEN, emailSent: true });
    expect(sendOnboardingInviteEmail).toHaveBeenCalledWith(
      'b', 'x@y.co', 'The Lines', 'Sam', `https://bandwith.app/?invite=${TOKEN}`, 'Musician', TOKEN
    );
  });
});

// Run-4 #7: a request deleted with its invitation is an answer, not a server failure.
describe('inviteDetails (220)', () => {
  it('reads the name and instrument of an invite by its token', async () => {
    const { inviteDetails } = await import('../invitations');
    mockRpc.mockResolvedValueOnce({ data: { name: 'Marta Cole', instrument: 'Drums' }, error: null });
    await expect(inviteDetails(TOKEN)).resolves.toEqual({ name: 'Marta Cole', instrument: 'Drums' });
    expect(mockRpc).toHaveBeenCalledWith('bw_invite_details', { p_token: TOKEN });
  });
  it('nothing (or a failed read) is null', async () => {
    const { inviteDetails } = await import('../invitations');
    mockRpc.mockResolvedValueOnce({ data: { name: null, instrument: null }, error: null });
    await expect(inviteDetails(TOKEN)).resolves.toBeNull();
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'function does not exist' } });
    await expect(inviteDetails(TOKEN)).resolves.toBeNull();
  });
});

describe('decideJoinRequest: a request that is gone', () => {
  it('maps join_request_not_found to its own code', async () => {
    const { decideJoinRequest } = await import('../invitations');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'join_request_not_found', code: 'P0002' } });
    await expect(decideJoinRequest('r1', true)).rejects.toMatchObject({ code: 'join_request_not_found' });
  });
});
