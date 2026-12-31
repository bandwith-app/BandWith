import { supabase } from '../supabase';
import { bandLinkUrl, toInviteError, type JoinRequestStatus } from './invitations';
import { t } from '@/lib/i18n';
import { whereTheAppIs } from '../inviteMessage';

/**
 * One link for the whole band (migration 368). An admin shares it where the band already talks; whoever opens it signs in
 * with any address and asks to come in, and an admin says yes (256's join requests). Its address is `/join?band=`, which
 * the apps of 2.0.2 and 2.1.0 don't take: there the browser opens, with today's web app.
 */
export type BandLinkState = 'none' | 'on' | 'off' | 'expired';

export interface BandLink {
  state: BandLinkState;
  token: string | null;
  expiresAt: string | null;
  /** The admin who made it. */
  madeBy: string | null;
  /** Nobody else can ask with it today (the server's daily limit); a new link starts again. */
  full?: boolean;
}

/** What the link says to whoever opens it: never anything from inside the band. */
export interface BandLinkLook {
  token: string;
  state: 'on' | 'off' | 'expired';
  /** Empty on a link that is off or has run out, to whoever has nothing to do with the band: it names nobody. */
  bandName: string;
  bandLogoUrl: string | null;
  inviterName: string | null;
  expiresAt: string | null;
  /** Where the account signed in stands with this band. */
  me: 'member' | 'pending' | 'declined' | null;
  bandId: string | null;
  requestId: string | null;
}

type Refusal = { code?: string; message?: string };
const missingFunction = (e: Refusal) => e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message ?? '');

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

function toLink(data: unknown): BandLink {
  const d = (data ?? {}) as Record<string, unknown>;
  const state = d.state === 'on' || d.state === 'off' || d.state === 'expired' ? d.state : 'none';
  return { state, token: text(d.token), expiresAt: text(d.expires_at), madeBy: text(d.made_by), full: d.full === true };
}

/** The band's link, for its admins. Null: this server has none yet (before 349). Throws InviteError. */
export async function getBandLink(bandId: string): Promise<BandLink | null> {
  const { data, error } = await supabase.rpc('bw_band_link', { p_band_id: bandId });
  if (error) {
    if (missingFunction(error)) return null;
    throw toInviteError(error);
  }
  return toLink(data);
}

/** Makes one. `old` is the link to replace, which stops working; made by somebody else meanwhile, that one comes back. */
export async function newBandLink(bandId: string, old?: string | null): Promise<BandLink> {
  const { data, error } = await supabase.rpc('bw_band_link_new', { p_band_id: bandId, p_old: old ?? null });
  if (error) throw toInviteError(error);
  return toLink(data);
}

export async function turnOffBandLink(bandId: string): Promise<BandLink> {
  const { data, error } = await supabase.rpc('bw_band_link_off', { p_band_id: bandId });
  if (error) throw toInviteError(error);
  return toLink(data);
}

/** What this token is. Null: not a band's link (an invitation, or nothing), or a server from before 349. Throws InviteError. */
export async function lookBandLink(token: string): Promise<BandLinkLook | null> {
  const { data, error } = await supabase.rpc('bw_band_link_look', { p_token: token });
  if (error) {
    if (missingFunction(error)) return null;
    throw toInviteError(error);
  }
  const d = (data ?? null) as Record<string, unknown> | null;
  if (!d || Array.isArray(d) || typeof d !== 'object') return null;
  const state = d.state === 'off' || d.state === 'expired' ? d.state : 'on';
  if (state === 'on' && !text(d.band_name)) return null;
  return {
    token,
    state,
    bandName: text(d.band_name) ?? '',
    bandLogoUrl: text(d.band_logo_url),
    inviterName: text(d.inviter_name),
    expiresAt: text(d.expires_at),
    me: d.me === 'member' || d.me === 'pending' || d.me === 'declined' ? d.me : null,
    bandId: text(d.band_id),
    requestId: text(d.request_id),
  };
}

/** Asks to come in. 'member': already in, or invited by email too. Throws InviteError. */
export async function askByBandLink(token: string): Promise<{ status: 'member' | 'pending' | 'declined'; requestId: string | null; bandId: string | null }> {
  const { data, error } = await supabase.rpc('bw_band_link_ask', { p_token: token });
  if (error) throw toInviteError(error);
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    status: d.status === 'member' || d.status === 'declined' ? d.status : 'pending',
    requestId: text(d.request_id),
    bandId: text(d.band_id),
  };
}

export interface MyJoinRequest {
  id: string;
  bandId: string;
  bandName: string;
  bandLogoUrl: string | null;
  byLink: boolean;
  status: JoinRequestStatus;
  createdAt: string;
}

/** The signed-in person's own requests, the newest first. Empty on a server from before 349; throws when the read fails. */
export async function myJoinRequests(): Promise<MyJoinRequest[]> {
  const { data, error } = await supabase.rpc('bw_my_join_requests');
  if (error) {
    if (missingFunction(error)) return [];
    throw toInviteError(error);
  }
  return (Array.isArray(data) ? data : []).map((r: Record<string, unknown>) => ({
    id: String(r.request_id),
    bandId: String(r.band_id),
    bandName: text(r.band_name) ?? '',
    bandLogoUrl: text(r.band_logo_url),
    byLink: r.by_link === true,
    status: r.status as JoinRequestStatus,
    createdAt: String(r.created_at ?? ''),
  }));
}

export interface JoinRequestPerson {
  name: string | null;
  instrument: string | null;
  byLink: boolean;
  /** In the band before: an admin took them out, or they left. */
  wasHere: 'removed' | 'left' | null;
  /** Over by itself: they got in another way, or were taken out. */
  closed?: boolean;
}

/** Who is asking, for the admins who answer. Never throws: without it a request says what it said before. */
export async function joinRequestPeople(ids: string[]): Promise<Map<string, JoinRequestPerson>> {
  const people = new Map<string, JoinRequestPerson>();
  if (!ids.length) return people;
  try {
    const { data, error } = await supabase.rpc('bw_join_request_people', { p_ids: ids });
    if (error || !Array.isArray(data)) return people;
    for (const r of data as Array<Record<string, unknown>>) {
      people.set(String(r.request_id), {
        name: text(r.name),
        instrument: text(r.instrument),
        byLink: r.by_link === true,
        wasHere: r.was_here === 'removed' || r.was_here === 'left' ? r.was_here : null,
        closed: r.closed === true,
      });
    }
  } catch {
    // No signal: the card shows without it.
  }
  return people;
}

/** What goes to the band's chat: what BandWith is, how to get in, who says yes. */
export function bandLinkMessage(band: string, token: string, admin?: string | null): string {
  return [
    t('Join {band} on BandWith: gigs, rehearsals and setlists in one app.', { band }),
    t('Already on BandWith? Sign in with the same email.'),
    admin ? t('Sign up with any email and ask to join. {name} lets you in.', { name: admin }) : t('Sign up with any email and ask to join.'),
    bandLinkUrl(token),
    ...whereTheAppIs(),
  ].join('\n');
}
