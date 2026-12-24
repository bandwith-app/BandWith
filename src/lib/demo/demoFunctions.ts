import type { Row } from './seed';

/**
 * The demo's edge functions (Dec 20 feedback, block 5 H3). `invite-member`
 * writes the band's invitation as the real one does (an account gets the
 * notice in the app, everyone gets a link); `send-email` "sends" it and marks
 * the invitation. Any other function answers success, as before.
 *
 * e2e only (dev builds; the public demo never reads it): localStorage
 * bw-e2e-fn-faults = {"send-email": "fail"} makes that function refuse, as
 * an email that did not go. `score-photo` also takes "off", "allowance" and
 * "failed".
 */
type Helpers = {
  table: (name: string) => Row[];
  persist: () => void;
  uuid: () => string;
  me: string;
};

const fnFaultOf = (fn: string): unknown => {
  if (!import.meta.env.DEV) return undefined;
  try {
    return (JSON.parse(localStorage.getItem('bw-e2e-fn-faults') || '{}') as Record<string, unknown>)[fn];
  } catch {
    return undefined;
  }
};
const fnFault = (fn: string): boolean => fnFaultOf(fn) === 'fail';

const refused = (status: number, message: string) => ({
  data: null,
  error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response(JSON.stringify({ success: false, error: message }), { status }),
  }),
});

export async function demoInvoke(name: string, opts: { body?: Record<string, unknown> } | undefined, h: Helpers) {
  const body = opts?.body ?? {};
  if (fnFault(name)) return refused(500, name === 'send-email' ? 'Could not send email' : 'Server error');
  // Reading a score from photos (switched off in the app; dev builds only).
  if (import.meta.env.DEV && name === 'score-photo') {
    const { demoScorePhoto } = await import('./demoScorePhoto');
    return demoScorePhoto(body, h.uuid, fnFaultOf(name));
  }
  if (name === 'invite-member') {
    const bandId = String(body.bandId ?? '');
    let email = typeof body.email === 'string' && body.email.includes('@') && !body.email.includes('•') ? body.email.trim().toLowerCase() : '';
    const invites = h.table('band_invitations');
    if (!email && typeof body.invitationId === 'string') {
      email = String(invites.find((r) => r.id === body.invitationId)?.email ?? '');
    }
    if (!email && typeof body.userId === 'string') {
      email = String(h.table('profiles').find((p) => p.id === body.userId)?.email ?? '').toLowerCase();
    }
    if (!email || !bandId) return refused(400, 'Missing or invalid email or bandId');
    const account = h.table('profiles').find((p) => String(p.email ?? '').toLowerCase() === email);
    if (account && h.table('band_members').some((m) => m.band_id === bandId && m.user_id === account.id && m.is_active !== false)) {
      return refused(409, 'Already a member of this band');
    }
    let row = invites.find((r) => r.band_id === bandId && String(r.email).toLowerCase() === email);
    if (!row) {
      row = { id: h.uuid(), band_id: bandId, email, token: h.uuid(), created_at: new Date().toISOString() };
      invites.push(row);
    }
    Object.assign(row, {
      role: body.role === 'admin' ? 'admin' : 'member',
      status: 'pending',
      invited_by: h.me,
      expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      ...(body.inviteeName || body.inviteeInstrument
        ? { invitee_name: body.inviteeName ?? null, invitee_instrument: body.inviteeInstrument ?? null }
        : {}),
    });
    h.persist();
    const band = h.table('bands').find((b) => b.id === bandId);
    const inviteUrl = `${typeof location !== 'undefined' ? location.origin : ''}/?invite=${row.token}`;
    const details = body.inviteeName || body.inviteeInstrument ? { detailsSaved: true } : {};
    return {
      data: account
        ? { success: true, userExists: true, userId: account.id, token: row.token, inviteUrl, bandName: band?.name ?? '', ...details }
        : { success: true, invited: true, token: row.token, inviteUrl, bandName: band?.name ?? '', ...details },
      error: null,
    };
  }
  if (name === 'send-email') {
    const data = (body.data ?? {}) as Record<string, unknown>;
    const row = typeof data.token === 'string' ? h.table('band_invitations').find((r) => r.token === data.token) : undefined;
    if (row) {
      row.email_sent_at = new Date().toISOString();
      h.persist();
    }
    return { data: { success: true, demo: true }, error: null };
  }
  return { data: { success: true, demo: true }, error: null };
}
