// 232 (privacy P13): a masked address ("ni•••@…", from member search or the
// Invited list) is never an address to invite; "Send again" for an invite
// whose address is hidden goes by its id and the server reads the address.
import { describe, expect, it } from 'vitest';
import { inviteEmail, isMaskedEmail } from '../../../supabase/functions/_shared/invite-email';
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
});
