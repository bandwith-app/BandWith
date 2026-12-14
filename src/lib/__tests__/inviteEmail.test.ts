// 232 (privacy P13): a masked address ("ni•••@…", from member search or the
// Invited list) is never an address to invite; "Send again" for an invite
// whose address is hidden goes by its id and the server reads the address.
import { describe, expect, it } from 'vitest';
import { inviteEmail, isMaskedEmail, maskInviteEmail, matchMaskedInvite } from '../../../supabase/functions/_shared/invite-email';
import inviteMember from '../../../supabase/functions/invite-member/index.ts?raw';

describe('invite-member: which address an invite goes to', () => {
  it('a real address, trimmed and lower-cased', () => {
    expect(inviteEmail('  Nina@Example.com ')).toBe('nina@example.com');
  });

  it('a masked address is refused, as are non-addresses', () => {
    expect(isMaskedEmail('ni•••@example.com')).toBe(true);
    expect(inviteEmail('ni•••@example.com')).toBe('');
    expect(inviteEmail('ni•••@example.com')).toBe('');
    expect(inviteEmail('not an email')).toBe('');
    expect(inviteEmail(undefined)).toBe('');
  });

  it('reads the address of an invitationId itself, on the service role, and checks the caller runs that band', () => {
    expect(inviteMember).toMatch(/invitationId/);
    expect(inviteMember).toMatch(/\.from\("band_invitations"\)\s*\.select\("band_id, email, role"\)\s*\.eq\("id", invitationId\)/);
    expect(inviteMember).toMatch(/bandId = inv\.band_id;/);
    // The admin check comes after the band is known from the invite.
    expect(inviteMember.indexOf('bandId = inv.band_id;')).toBeLessThan(inviteMember.indexOf('requireBandAdmin(supabaseAdmin, caller.id, bandId)'));
    expect(inviteMember).not.toMatch(/EMAIL_RE\.test/);
  });

  // Builds shipped before 232 send "Send again" with the address the list shows:
  // masked for an account. The server finds that band's one invite behind the
  // mask, after checking the caller runs the band, so old builds keep working.
  it('masks like 232 does (two letters, •••, the domain)', () => {
    expect(maskInviteEmail('Nina.Rossi@Example.com')).toBe('ni•••@example.com');
    expect(maskInviteEmail('a@x.io')).toBe('a•••@x.io');
  });

  it("a masked \"Send again\" from an old build finds the band's one invite behind the mask", () => {
    const rows = [
      { email: 'nina@example.com', role: 'member' },
      { email: 'paul@example.com', role: 'admin' },
    ];
    expect(matchMaskedInvite('ni•••@example.com', rows)).toEqual({ email: 'nina@example.com', role: 'member' });
    expect(matchMaskedInvite('NI•••@EXAMPLE.COM', rows)?.email).toBe('nina@example.com');
    // No match, two matches, or not a masked text: nothing.
    expect(matchMaskedInvite('zz•••@example.com', rows)).toBeNull();
    expect(matchMaskedInvite('ni•••@example.com', [...rows, { email: 'nico@example.com', role: 'member' }])).toBeNull();
    expect(matchMaskedInvite('nina@example.com', rows)).toBeNull();
  });

  it('the masked lookup runs only after the admin check, on that band, on open invites', () => {
    const i = inviteMember.indexOf('matchMaskedInvite(');
    expect(i).toBeGreaterThan(0);
    const before = inviteMember.slice(0, i);
    expect(before.lastIndexOf('requireBandAdmin(supabaseAdmin, caller.id, bandId)')).toBeGreaterThan(before.lastIndexOf('isMaskedEmail('));
    expect(inviteMember).toMatch(/\.eq\("band_id", bandId\)\s*\.in\("status", \["pending", "expired", "declined"\]\)/);
  });
});
