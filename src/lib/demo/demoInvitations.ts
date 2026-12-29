/**
 * The invitee's side of the band invites in the demo, on the demo tables, with the server's rules
 * (Dec 20 feedback, block 5 H3: the e2e suite reads, accepts, declines and asks to join through
 * the demo): bw_preview_invitation (053), bw_my_pending_invitations (044), bw_accept_invitation
 * (113), bw_decline_invitation (044) and by token (106), bw_invitation_state and bw_undecline_invitation (348),
 * bw_request_join_with_invite (256), and 293's bw_invite_details
 * with its two triggers (joined: instrument and name where empty; declined: the admin's notice).
 * Notices are written in English only.
 */
import type { Row } from './seed';

export interface DemoInviteCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uuid: () => string;
  me: string;
  email: string;
}

type Reply = { data: unknown; error: { message: string; code: string } | null };

const ok = (data: unknown = null): Reply => ({ data, error: null });
const refuse = (message: string, code: string): Reply => ({ data: null, error: { message, code } });
const text = (v: unknown) => String(v ?? '').trim();
const lapsed = (r: Row) => !!r.expires_at && Date.parse(String(r.expires_at)) <= Date.now();

export function demoInvitationRpc(fn: string, args: Row, ctx: DemoInviteCtx): Reply {
  const invites = ctx.table('band_invitations');
  const email = ctx.email.toLowerCase();
  const byToken = () => invites.find((r) => !!args.p_token && r.token === args.p_token);
  const band = (id: unknown) => ctx.table('bands').find((b) => b.id === id);
  const active = (bandId: unknown) => ctx.table('band_members').filter((m) => m.band_id === bandId && m.is_active !== false);
  const admins = (bandId: unknown) => active(bandId).filter((m) => m.role === 'admin').map((m) => String(m.user_id));
  const profile = (id: unknown) => ctx.table('profiles').find((p) => p.id === id);
  const invitedBy = (inv: Row) => profile(inv.invited_by)?.full_name ?? null;
  const open = (inv: Row) => inv.status === 'pending' && !lapsed(inv);
  const notify = (userId: string, bandId: unknown, title: string, body: string, data: Row) => {
    ctx.table('notifications').push({
      id: ctx.uuid(), user_id: userId, band_id: bandId, type: 'system', title, body, data: { server: true, band_id: bandId, ...data },
      read: false, priority: 'normal', created_at: new Date().toISOString(),
    });
  };

  if (fn === 'bw_preview_invitation') {
    const inv = byToken();
    const b = inv && band(inv.band_id);
    if (!inv || !b || !open(inv)) return ok([]);
    return ok([{
      id: inv.id, band_id: inv.band_id, email: inv.email, role: inv.role, status: inv.status, created_at: inv.created_at, expires_at: inv.expires_at ?? null,
      band_name: b.name, band_logo_url: b.logo_url ?? null, band_description: b.description ?? null,
      member_count: active(inv.band_id).length, inviter_name: invitedBy(inv), gigs_this_year: 0,
    }]);
  }
  if (fn === 'bw_my_pending_invitations') {
    const mine = invites.filter((r) => String(r.email).toLowerCase() === email && open(r) && !active(r.band_id).some((m) => m.user_id === ctx.me));
    return ok(mine.map((r) => ({
      id: r.id, band_id: r.band_id, role: r.role, created_at: r.created_at, expires_at: r.expires_at ?? null,
      band_name: band(r.band_id)?.name ?? '', band_logo_url: null, member_count: active(r.band_id).length, inviter_name: invitedBy(r),
    })));
  }
  if (fn === 'bw_invite_details') {
    const inv = byToken();
    if (!inv || !['pending', 'accepted'].includes(String(inv.status))) return ok(null);
    return ok({ name: text(inv.invitee_name) || null, instrument: text(inv.invitee_instrument) || null });
  }
  // 348: what became of an invite, and a no taken back.
  if (fn === 'bw_invitation_state') {
    const inv = byToken();
    if (!inv) return ok({ state: 'gone' });
    const band_name = band(inv.band_id)?.name ?? null;
    if (active(inv.band_id).some((m) => m.user_id === ctx.me)) return ok({ state: 'member', band_name, band_id: inv.band_id });
    const state = inv.status === 'pending' ? (lapsed(inv) ? 'expired' : 'pending') : ['accepted', 'declined', 'expired'].includes(String(inv.status)) ? inv.status : 'gone';
    return ok({ state, band_name, can_undo: state === 'declined' && !lapsed(inv) });
  }
  if (fn === 'bw_undecline_invitation') {
    const inv = byToken();
    if (!inv || inv.status !== 'declined' || lapsed(inv)) return refuse('invite_not_found', 'P0002');
    inv.status = 'pending';
    const notices = ctx.table('notifications');
    for (let i = notices.length - 1; i >= 0; i--) {
      const d = notices[i].data as Row | null;
      if (d?.kind === 'invite_declined' && d.invitation_id === inv.id) notices.splice(i, 1);
    }
    ctx.persist();
    return ok();
  }
  if (fn === 'bw_decline_invitation' || fn === 'bw_decline_invitation_by_token') {
    const inv = fn === 'bw_decline_invitation'
      ? invites.find((r) => r.id === args.p_invitation_id && r.status === 'pending' && String(r.email).toLowerCase() === email)
      : byToken();
    if (fn === 'bw_decline_invitation_by_token' && (!inv || !open(inv))) return refuse('invite_not_found', 'P0002');
    if (!inv) return ok();
    inv.status = 'declined';
    const to = admins(inv.band_id).includes(String(inv.invited_by)) ? [String(inv.invited_by)] : admins(inv.band_id);
    const mine = text(profile(ctx.me)?.full_name);
    const named = mine && !mine.includes('@') && mine.toLowerCase() !== email.split('@')[0] ? mine : '';
    const who = named || text(inv.invitee_name) || `${email.split('@')[0].slice(0, 2)}•••@${email.split('@')[1]}`;
    const name = band(inv.band_id)?.name ?? '';
    to.forEach((u) => notify(u, inv.band_id, `${who} declined`, `Invite to ${name}`, { kind: 'invite_declined', invitation_id: inv.id, band_name: name, name: who }));
    ctx.persist();
    return ok();
  }
  if (fn === 'bw_accept_invitation') {
    const inv = args.p_token ? byToken() : invites.find((r) => r.id === args.p_invitation_id);
    if (!inv || !['pending', 'accepted'].includes(String(inv.status))) return refuse('invite_not_found', 'P0002');
    if (String(inv.email).toLowerCase() !== email) return refuse('invite_email_mismatch', '42501');
    if (inv.status === 'accepted') return inv.accepted_by === ctx.me ? ok(inv.band_id) : refuse('invite_not_found', 'P0002');
    if (lapsed(inv)) {
      inv.status = 'expired';
      ctx.persist();
      return refuse('invite_expired', 'P0001');
    }
    const me = profile(ctx.me);
    const members = ctx.table('band_members');
    let m = members.find((r) => r.band_id === inv.band_id && r.user_id === ctx.me);
    if (!m) {
      m = { id: ctx.uuid(), band_id: inv.band_id, user_id: ctx.me, role: inv.role ?? 'member', joined_at: new Date().toISOString() };
      members.push(m);
    } else if (m.role !== 'admin') m.role = inv.role ?? 'member';
    Object.assign(m, { is_active: true, left_at: null, instrument: text(m.instrument) || text(me?.instrument) || text(inv.invitee_instrument) || null });
    Object.assign(inv, { status: 'accepted', accepted_at: new Date().toISOString(), accepted_by: ctx.me });
    if (me && (!me.user_mode || me.user_mode === 'solo')) me.user_mode = 'member';
    if (me && !text(me.full_name) && text(inv.invitee_name)) me.full_name = text(inv.invitee_name);
    ctx.persist();
    return ok(inv.band_id);
  }
  // bw_request_join_with_invite
  const inv = byToken();
  if (!inv || inv.status !== 'pending') return refuse('invite_not_found', 'P0002');
  if (lapsed(inv)) {
    inv.status = 'expired';
    ctx.persist();
    return refuse('invite_expired', 'P0001');
  }
  if (String(inv.email).toLowerCase() === email) return refuse('invite_email_matches', 'P0001');
  if (active(inv.band_id).some((m) => m.user_id === ctx.me)) return ok({ status: 'member', band_id: inv.band_id });
  const requests = ctx.table('band_join_requests');
  let req = requests.find((r) => r.invitation_id === inv.id && r.status === 'pending');
  if (req && req.user_id !== ctx.me) return refuse('join_request_exists', 'P0001');
  if (!req) {
    req = {
      id: ctx.uuid(), invitation_id: inv.id, band_id: inv.band_id, user_id: ctx.me, invited_email: inv.email, accepted_email: email,
      status: 'pending', expires_at: inv.expires_at ?? null, created_at: new Date().toISOString(),
    };
    requests.push(req);
    const who = text(profile(ctx.me)?.full_name) || email;
    const name = band(inv.band_id)?.name ?? '';
    const requestId = req.id;
    admins(inv.band_id).forEach((u) => notify(u, inv.band_id, `${who} wants to join ${name}`, `With a different email (${email}). Approve or decline.`, {
      kind: 'join_request', request_id: requestId, name: who, email, band_name: name, invited_email: inv.email,
    }));
    ctx.persist();
  }
  return ok({ status: 'pending', request_id: req.id, band_id: inv.band_id });
}
