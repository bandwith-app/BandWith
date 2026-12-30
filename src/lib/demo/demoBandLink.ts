/**
 * The band's one link in the demo, on the demo tables, with the server's rules (349): the admins' side, whoever opens it,
 * and the admins' answer. Notices in English only, as in demoInvitations.ts.
 */
import type { Row } from './seed';
import type { DemoInviteCtx } from './demoInvitations';

type Reply = { data: unknown; error: { message: string; code: string } | null };
export type DemoLinkCtx = Omit<DemoInviteCtx, 'me'> & { me: string | null };

const DAY = 86_400_000;
const ok = (data: unknown = null): Reply => ({ data, error: null });
const refuse = (message: string, code = 'P0001'): Reply => ({ data: null, error: { message, code } });
const text = (v: unknown) => String(v ?? '').trim();
const past = (v: unknown) => !!v && Date.parse(String(v)) <= Date.now();
const later = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const linkOf = (token: unknown, ctx: DemoLinkCtx) => (token ? ctx.table('band_invite_links').find((l) => l.token === token) : undefined);

export function demoBandLinkRpc(fn: string, args: Row, ctx: DemoLinkCtx): Reply {
  const links = ctx.table('band_invite_links');
  const requests = ctx.table('band_join_requests');
  const band = (id: unknown) => ctx.table('bands').find((b) => b.id === id);
  const profile = (id: unknown) => ctx.table('profiles').find((p) => p.id === id);
  const inBand = (bandId: unknown, userId: unknown) =>
    ctx.table('band_members').some((m) => m.band_id === bandId && m.user_id === userId && m.is_active !== false);
  const admins = (bandId: unknown) =>
    ctx.table('band_members').filter((m) => m.band_id === bandId && m.is_active !== false && m.role === 'admin').map((m) => String(m.user_id));
  const inviter = (l: Row) => text(profile(l.created_by)?.full_name) || null;
  const live = (r: Row) => r.status === 'pending' && !past(r.expires_at);
  const mineBy = (bandId: unknown) =>
    requests.filter((r) => r.band_id === bandId && r.user_id === ctx.me && r.link_id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  const lately = (r?: Row) => !!r && r.status === 'declined' && Date.parse(String(r.decided_at ?? r.created_at)) > Date.now() - 30 * DAY;

  if (fn === 'bw_band_link_look') {
    const l = linkOf(args.p_token, ctx);
    if (!l) return ok(null);
    const r = ctx.me ? mineBy(l.band_id) : undefined;
    const me = !ctx.me ? null : inBand(l.band_id, ctx.me) ? 'member' : r && live(r) ? 'pending' : lately(r) ? 'declined' : null;
    const state = l.ended_at ? 'off' : past(l.expires_at) ? 'expired' : 'on';
    // Off or run out: that and no more, to whoever has nothing to do with the band.
    if (state !== 'on' && !me) return ok({ state });
    return ok({
      state,
      band_name: band(l.band_id)?.name ?? '', band_logo_url: band(l.band_id)?.logo_url ?? null, inviter_name: inviter(l), expires_at: l.expires_at, me,
      band_id: me === 'member' ? l.band_id : null, request_id: me === 'pending' || me === 'declined' ? r!.id : null,
    });
  }

  if (!ctx.me) return refuse('not_authenticated', '28000');

  if (fn === 'bw_my_join_requests') {
    return ok(
      requests
        .filter((r) => r.user_id === ctx.me)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((r) => ({
          request_id: r.id, band_id: r.band_id, band_name: band(r.band_id)?.name ?? '', band_logo_url: band(r.band_id)?.logo_url ?? null, by_link: !!r.link_id,
          status: r.status !== 'pending' ? r.status : inBand(r.band_id, ctx.me) ? 'approved' : live(r) ? 'pending' : 'expired',
          created_at: r.created_at, decided_at: r.decided_at ?? null, expires_at: r.expires_at ?? null,
        })),
    );
  }

  if (fn === 'bw_join_request_people') {
    const ids = (args.p_ids ?? []) as string[];
    return ok(
      requests.filter((r) => ids.includes(String(r.id)) && admins(r.band_id).includes(ctx.me!)).map((r) => {
        const gone = ctx.table('notifications').find((n) => n.band_id === r.band_id && n.type === 'member_left' && n.data?.member_user_id === r.user_id);
        const asleep = ctx.table('band_members').some((m) => m.band_id === r.band_id && m.user_id === r.user_id && m.is_active === false);
        return {
          request_id: r.id, name: text(profile(r.user_id)?.full_name) || null, instrument: text(profile(r.user_id)?.instrument) || null, by_link: !!r.link_id,
          was_here: String(gone?.data?.removed ?? '') === 'true' ? 'removed' : gone || asleep ? 'left' : null, is_member: inBand(r.band_id, r.user_id),
        };
      }),
    );
  }

  if (fn === 'bw_band_link_ask') {
    const l = linkOf(args.p_token, ctx);
    if (!l) return refuse('invite_not_found', 'P0002');
    if (inBand(l.band_id, ctx.me)) return ok({ status: 'member', band_id: l.band_id });
    const r = mineBy(l.band_id);
    if (r && live(r)) return ok({ status: 'pending', request_id: r.id, band_id: l.band_id });
    if (l.ended_at) return refuse('invite_not_found', 'P0002');
    if (past(l.expires_at)) return refuse('invite_expired');
    if (lately(r)) return ok({ status: 'declined', request_id: r!.id });
    if (requests.filter((x) => x.user_id === ctx.me && x.link_id && Date.parse(String(x.created_at)) > Date.now() - DAY).length >= 10) return refuse('too_many_requests');
    const asked: Row = {
      id: ctx.uuid(), link_id: l.id, invitation_id: null, band_id: l.band_id, user_id: ctx.me, invited_email: '', accepted_email: ctx.email.toLowerCase(),
      status: 'pending', created_at: new Date().toISOString(), expires_at: later(30),
    };
    requests.push(asked);
    const name = text(profile(ctx.me)?.full_name) || ctx.email;
    const bandName = band(l.band_id)?.name ?? '';
    for (const userId of admins(l.band_id)) {
      ctx.table('notifications').push({
        id: ctx.uuid(), user_id: userId, band_id: l.band_id, type: 'system', title: `${name} wants to join ${bandName}`,
        body: `With the band’s link (${asked.accepted_email}). Approve or decline.`, read: false, priority: 'normal', created_at: asked.created_at,
        data: {
          server: true, band_id: l.band_id, kind: 'join_request', request_id: asked.id, name, email: asked.accepted_email, band_name: bandName,
          instrument: text(profile(ctx.me)?.instrument) || null, by_link: true,
        },
      });
    }
    ctx.persist();
    return ok({ status: 'pending', request_id: asked.id, band_id: l.band_id });
  }

  // The admins' side.
  if (!admins(args.p_band_id).includes(ctx.me)) return refuse('not_band_admin', '42501');
  const now = links.find((l) => l.band_id === args.p_band_id && !l.ended_at);
  if (fn === 'bw_band_link_off' && now) {
    now.ended_at = new Date().toISOString();
    ctx.persist();
  }
  if (fn === 'bw_band_link_new' && !(now && !past(now.expires_at) && now.token !== args.p_old)) {
    if (now) now.ended_at = new Date().toISOString();
    links.push({ id: ctx.uuid(), band_id: args.p_band_id, token: ctx.uuid(), created_by: ctx.me, created_at: new Date().toISOString(), expires_at: later(30), ended_at: null });
    ctx.persist();
  }
  const mine = links.filter((l) => l.band_id === args.p_band_id);
  const l = mine.find((x) => !x.ended_at) ?? mine[mine.length - 1];
  if (!l) return ok({ state: 'none' });
  if (l.ended_at) return ok({ state: 'off', ended_at: l.ended_at });
  return ok({ state: past(l.expires_at) ? 'expired' : 'on', token: l.token, expires_at: l.expires_at, made_by: inviter(l) });
}

/** The same token in the functions of the invitations, as 349 answers the apps from before. Null: not a link's. */
export function demoLinkInInvitations(fn: string, args: Row, ctx: DemoLinkCtx): Reply | null {
  const l = linkOf(args.p_token, ctx);
  if (!l) return null;
  const good = !l.ended_at && !past(l.expires_at);
  if (fn === 'bw_preview_invitation') {
    const b = ctx.table('bands').find((x) => x.id === l.band_id);
    return ok(good && b ? [{
      id: l.id, band_id: l.band_id, email: ctx.me ? 'any email' : '', role: 'member', status: 'pending', created_at: l.created_at, expires_at: l.expires_at,
      band_name: b.name, band_logo_url: b.logo_url ?? null, band_description: null, member_count: null,
      inviter_name: text(ctx.table('profiles').find((p) => p.id === l.created_by)?.full_name) || null, gigs_this_year: null,
    }] : []);
  }
  // The older apps' Join: it asks, and no band comes back.
  if (fn === 'bw_accept_invitation') {
    const asked = demoBandLinkRpc('bw_band_link_ask', args, ctx);
    if (asked.error) return asked;
    const a = asked.data as { status: string; band_id?: string };
    return a.status === 'member' ? ok(a.band_id) : a.status === 'pending' ? ok(null) : refuse('invite_not_found', 'P0002');
  }
  if (fn === 'bw_request_join_with_invite') return demoBandLinkRpc('bw_band_link_ask', args, ctx);
  return null;
}

/** An admin's answer to a request made by link. */
export function demoLinkDecide(req: Row, approve: boolean, ctx: DemoLinkCtx): Reply {
  if (req.status !== 'pending') return ok({ status: req.status, band_id: req.band_id });
  const status = past(req.expires_at) ? 'expired' : approve ? 'approved' : 'declined';
  const who = ctx.table('profiles').find((p) => p.id === req.user_id);
  if (status === 'approved') {
    const members = ctx.table('band_members');
    const was = members.find((m) => m.band_id === req.band_id && m.user_id === req.user_id);
    if (was) Object.assign(was, { is_active: true, left_at: null, role: 'member' });
    else members.push({ id: ctx.uuid(), band_id: req.band_id, user_id: req.user_id, role: 'member', is_active: true, left_at: null, joined_at: new Date().toISOString(), instrument: text(who?.instrument) || null });
  }
  Object.assign(req, { status, decided_at: new Date().toISOString(), decided_by: ctx.me });
  for (const n of ctx.table('notifications')) if (n.data?.kind === 'join_request' && n.data?.request_id === req.id) n.read = true;
  ctx.persist();
  return ok({ status, band_id: req.band_id });
}
