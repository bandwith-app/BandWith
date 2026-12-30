import { supabase } from '../supabase';
import { noteNotifyMoment } from '@/lib/notifyAsk';
import { deletionRefusalMessage } from '@/lib/deletionRefusal';
import { UserError } from '@/lib/userError';
import { sendOnboardingInviteEmail } from './email';
import type { InviteData } from '@/app/components/onboarding/JoinerInviteLanding';
import { t } from '@/lib/i18n';
import { APP_URL } from '@/lib/appUrl';
import { invitesChanged } from '@/lib/inviteEvents';

/**
 * Band invitations (table `band_invitations`, migration 044).
 *
 * - An invitation has a random UUID token. The invite link is `<app>/invite?invite=<token>`; links sent before are `/?invite=<token>`
 *   and the token itself is the "invite code" people can paste.
 * - Joining always goes through the `bw_accept_invitation` RPC, which checks
 *   that the invitation email matches the signed-in account.
 */

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * The token in the band's link (`<app>/join?band=`, 368), written without dashes: 2.0.2 and 2.1.0 look for `?invite=` and a
 * token with dashes, so they neither open nor read it. Also on the address a confirmation email comes back to.
 */
function bandTokenIn(input: string): string | null {
  const m = input.match(/\/(?:join|auth\/callback)\?(?:[^\s#]*&)?band=([0-9a-f]{32})(?![0-9a-f])/i);
  return m ? m[1].toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-') : null;
}

/** Extracts the invitation token from a pasted code or invite link. */
export function parseInviteCode(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const band = bandTokenIn(trimmed);
  if (band) return band;
  try {
    const url = new URL(trimmed);
    const fromQuery = url.searchParams.get('invite');
    if (fromQuery && UUID_RE.test(fromQuery)) return fromQuery.match(UUID_RE)![0].toLowerCase();
  } catch {
    // not a URL
  }
  const match = trimmed.match(UUID_RE);
  return match ? match[0].toLowerCase() : null;
}

/** Reads `?invite=<token>` from a URL (web location or native deep link). */
export function inviteTokenFromUrl(href: string): string | null {
  const band = bandTokenIn(href);
  if (band) return band;
  try {
    const url = new URL(href);
    const raw = url.searchParams.get('invite');
    return raw ? parseInviteCode(raw) : null;
  } catch {
    return null;
  }
}

export type InviteErrorCode =
  | 'invite_not_found'
  | 'invite_expired'
  | 'invite_used'
  | 'invite_email_mismatch'
  | 'join_request_exists'
  | 'join_request_not_found'
  | 'too_many_requests'
  | 'not_band_admin'
  | 'not_authenticated'
  | 'invalid_code'
  | 'network'
  | 'server';

export class InviteError extends Error {
  constructor(public code: InviteErrorCode, message?: string) {
    super(message ?? inviteErrorMessage(code));
    this.name = 'InviteError';
  }
}

export function inviteErrorMessage(code: InviteErrorCode, email?: string): string {
  switch (code) {
    case 'invalid_code':
      return t('That doesn’t look like an invite code. Paste the full code or the invite link.');
    case 'invite_not_found':
      return t('This invite isn’t valid any more. Ask your band admin for a new one.');
    case 'invite_used':
      return t('This invite was already used. Sign in with the account that joined, or ask your band admin for a new one.');
    case 'invite_expired':
      return t('This invite has expired. Ask your band admin for a new one.');
    case 'invite_email_mismatch':
      return t('This invite was sent to a different email. Sign in with {email} to join.', { email: email || t('that email') });
    case 'join_request_exists':
      return t('Someone else already asked to join with this invite. Ask your band admin for your own.');
    case 'join_request_not_found':
      // Run-4 #7: its invitation was cancelled (deleted with its requests).
      return t('This request ended: its invite was used or canceled.');
    case 'too_many_requests':
      return t('Too many requests for now. Try again tomorrow, or ask an admin to invite you by email.');
    case 'not_band_admin':
      return t('Only the band’s admins can answer this request.');
    case 'not_authenticated':
      return t('Sign in to join the band.');
    case 'server':
      return t('Something went wrong on our side. Try again in a moment.');
    default:
      return t('We couldn’t check the invite. Check your connection and try again.');
  }
}

export function toInviteError(error: { message?: string } | null | undefined): InviteError {
  const msg = error?.message ?? '';
  const known: InviteErrorCode[] = [
    'invite_not_found',
    'invite_expired',
    'invite_email_mismatch',
    'join_request_exists',
    'join_request_not_found',
    'too_many_requests',
    'not_band_admin',
    'not_authenticated',
  ];
  const knownCode = known.find((c) => msg.includes(c));
  if (knownCode) return new InviteError(knownCode);
  // The session ended meanwhile: since 342 the server refuses a visitor before the function answers.
  if (/permission denied for function/i.test(msg)) return new InviteError('not_authenticated');
  // Someone in the band is deleting their account (180): wait a few minutes.
  const deleting = deletionRefusalMessage(error);
  if (deleting) return new InviteError('server', deleting);
  // Only a failed request is a connection problem; a database error is not,
  // and calling it one sent people checking their Wi-Fi for a server bug.
  const offline =
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    /failed to fetch|load failed|network|timed? ?out|fetch/i.test(msg);
  if (!offline) console.warn('[Invite] Unexpected server error:', msg);
  return new InviteError(offline ? 'network' : 'server');
}

interface PreviewRow {
  id: string;
  band_id: string;
  email: string;
  role: string;
  status: string;
  created_at: string;
  expires_at: string;
  band_name: string;
  band_logo_url: string | null;
  band_description: string | null;
  member_count: number | string | null;
  inviter_name: string | null;
  gigs_this_year?: number | string | null;
}

export function previewRowToInviteData(row: PreviewRow): InviteData {
  return {
    id: row.id,
    band_id: row.band_id,
    email: row.email,
    role: row.role === 'admin' ? 'admin' : 'member',
    status: row.status,
    created_at: row.created_at,
    expires_at: row.expires_at,
    band: {
      id: row.band_id,
      name: row.band_name,
      logo_url: row.band_logo_url ?? undefined,
      description: row.band_description ?? undefined,
    },
    member_count: Number(row.member_count ?? 0),
    gigs_this_year: row.gigs_this_year == null ? undefined : Number(row.gigs_this_year),
    inviter: row.inviter_name ? { full_name: row.inviter_name } : undefined,
  };
}

/** Band details for an invite token. Throws InviteError. */
export async function previewInvitation(token: string): Promise<InviteData> {
  const { data, error } = await supabase.rpc('bw_preview_invitation', { p_token: token });
  if (error) throw toInviteError(error);
  const row = (Array.isArray(data) ? data[0] : data) as PreviewRow | undefined;
  if (!row) throw new InviteError('invite_not_found');
  return previewRowToInviteData(row);
}

/**
 * What became of an invite that no longer opens (migration 348): used, declined, expired, or that whoever asks is in the
 * band already (`bandId`, only then). Null when the server can't say (before 348, no answer): the old words hold.
 */
export interface InvitationState {
  state: 'pending' | 'member' | 'accepted' | 'declined' | 'expired' | 'gone';
  bandName: string | null;
  bandId: string | null;
  /** Declined, and it can still be opened again. */
  canUndo: boolean;
}

export async function invitationState(token: string): Promise<InvitationState | null> {
  try {
    const { data, error } = await supabase.rpc('bw_invitation_state', { p_token: token });
    const d = data as { state?: InvitationState['state']; band_name?: string; band_id?: string; can_undo?: boolean } | null;
    if (error || !d || typeof d.state !== 'string') return null;
    return { state: d.state, bandName: d.band_name ?? null, bandId: d.band_id ?? null, canUndo: d.can_undo === true };
  } catch {
    return null;
  }
}

/** Takes a decline back while the invite would still be good (348). Throws InviteError. */
export async function undeclineInvitation(token: string): Promise<void> {
  const { error } = await supabase.rpc('bw_undecline_invitation', { p_token: token });
  if (error) throw toInviteError(error);
}

/** Joins the band. Returns the band id. Throws InviteError. */
export async function acceptInvitation(
  ref: { token: string } | { invitationId: string }
): Promise<string> {
  const params =
    'token' in ref
      ? { p_token: ref.token, p_invitation_id: null }
      : { p_token: null, p_invitation_id: ref.invitationId };
  const { data, error } = await supabase.rpc('bw_accept_invitation', params);
  if (error) throw toInviteError(error);
  noteNotifyMoment();
  return data as string;
}

export type JoinRequestStatus = 'pending' | 'approved' | 'declined' | 'expired' | 'cancelled' | 'member' | 'closed';

/**
 * UX audit E-14 (migration 256): an invite link opened while signed in with
 * another email asks the band's admins instead of joining. Same email: use
 * acceptInvitation. Throws InviteError.
 */
export async function requestJoinWithInvite(
  token: string
): Promise<{ status: JoinRequestStatus; requestId?: string; bandId?: string }> {
  const { data, error } = await supabase.rpc('bw_request_join_with_invite', { p_token: token });
  if (error) throw toInviteError(error);
  const d = (data ?? {}) as { status?: JoinRequestStatus; request_id?: string; band_id?: string };
  return { status: d.status ?? 'pending', requestId: d.request_id, bandId: d.band_id };
}

/** The requester's own request (readable by them and the band's admins only). */
export async function joinRequestStatus(requestId: string): Promise<JoinRequestStatus | null> {
  const { data, error } = await supabase
    .from('band_join_requests')
    .select('status, expires_at')
    .eq('id', requestId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as { status: JoinRequestStatus; expires_at: string | null };
  if (row.status === 'pending' && row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return 'expired';
  return row.status;
}

/**
 * Whether this account's own request on an invite still waits (third walk P3). Whoever asked may read their own row
 * (256), nobody else's: a request of another person is never said. Not read: false, and the invite asks as before.
 */
export async function askedToJoin(invitationId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('band_join_requests')
    .select('status, expires_at')
    .eq('invitation_id', invitationId)
    .eq('user_id', userId)
    .eq('status', 'pending');
  if (error) return false;
  return ((data ?? []) as { expires_at: string | null }[]).some((r) => !r.expires_at || new Date(r.expires_at).getTime() > Date.now());
}

/** An admin approves or declines (checked on the server). Throws InviteError. */
export async function decideJoinRequest(requestId: string, approve: boolean): Promise<JoinRequestStatus> {
  const { data, error } = await supabase.rpc('bw_decide_join_request', { p_request_id: requestId, p_approve: approve });
  if (error) throw toInviteError(error);
  const d = (data ?? {}) as { status?: JoinRequestStatus; by_itself?: boolean };
  // 368: it was over before this tap, and nobody answered it.
  if (d.by_itself) return 'closed';
  return d.status ?? (approve ? 'approved' : 'declined');
}

export async function declineInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc('bw_decline_invitation', { p_invitation_id: invitationId });
  if (error) throw toInviteError(error);
}

/**
 * Declines from the invite link before signing in: holding the token is the
 * proof, as for the preview (migration 102). Throws InviteError.
 */
export async function declineInvitationByToken(token: string): Promise<void> {
  const { error } = await supabase.rpc('bw_decline_invitation_by_token', { p_token: token });
  if (error) throw toInviteError(error);
}

export interface PendingInvitation {
  id: string;
  bandId: string;
  bandName: string;
  bandLogoUrl?: string;
  role: 'admin' | 'member';
  memberCount: number;
  inviterName?: string;
  expiresAt: string | null;
}

/**
 * Invitations waiting for the signed-in user. Throws when the read fails
 * (Dec 20 feedback 203): a failed read is not "no invites".
 */
export async function getMyPendingInvitations(): Promise<PendingInvitation[]> {
  const { data, error } = await supabase.rpc('bw_my_pending_invitations');
  if (error) throw error;
  if (!Array.isArray(data)) return [];
  return data.map((row: any) => ({
    id: row.id,
    bandId: row.band_id,
    bandName: row.band_name,
    bandLogoUrl: row.band_logo_url ?? undefined,
    role: row.role === 'admin' ? 'admin' : 'member',
    memberCount: Number(row.member_count ?? 0),
    inviterName: row.inviter_name ?? undefined,
    expiresAt: row.expires_at ?? null,
  }));
}

/** An invite the band sent that hasn't turned into a member (migration 166). */
export interface BandInvitation {
  id: string;
  email: string;
  role: 'admin' | 'member';
  /** waiting = can still be accepted; expired = past its date; declined = said no. */
  status: 'waiting' | 'expired' | 'declined';
  sentAt: string;
  expiresAt: string | null;
  emailSent: boolean;
  token: string;
  inviterName: string | null;
  /** They already have a BandWith account: the invite shows in their app. */
  hasAccount: boolean;
  /**
   * 232 (privacy P13): `email` is masked ("ni•••@…") because they have an
   * account; send it again by its id, never by that text.
   */
  emailHidden: boolean;
  /** Their name, when the address is hidden. */
  inviteeName: string | null;
}

/**
 * The invite link someone opens to join (same as the email's). Its own path, `/invite`, so that the phones can open the app
 * for an invite and for nothing else (docs/release-checklist.md); the token stays in `?invite=`, which every app version reads.
 */
export const inviteLink = (token: string) => `${APP_URL}/invite?invite=${token}`;
/** The band's one link: an address of its own (see bandTokenIn). */
export const bandLinkUrl = (token: string) => `${APP_URL}/join?band=${token.replace(/-/g, '')}`;

const missingFunction = (error: { code?: string; message?: string }) =>
  error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message ?? '');

/**
 * Band members → Invited (admins only): the band's invites that are waiting,
 * expired or declined. `unavailable` until migration 166 is on the server.
 */
export async function listBandInvitations(bandId: string): Promise<{ invites: BandInvitation[]; unavailable: boolean }> {
  const { data, error } = await supabase.rpc('bw_band_invitations', { p_band_id: bandId });
  if (error) {
    if (missingFunction(error)) return { invites: [], unavailable: true };
    throw error;
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    unavailable: false,
    invites: rows.map((row: any): BandInvitation => ({
      id: row.id,
      email: row.email,
      role: row.role === 'admin' ? 'admin' : 'member',
      status: row.status === 'declined' ? 'declined' : row.status === 'expired' ? 'expired' : 'waiting',
      sentAt: row.created_at,
      expiresAt: row.expires_at ?? null,
      emailSent: !!row.email_sent_at,
      token: row.token,
      inviterName: row.inviter_name ?? null,
      hasAccount: !!row.has_account,
      emailHidden: !!row.email_hidden,
      inviteeName: row.invitee_name ?? null,
    })),
  };
}

/** Cancels an invite that hasn't been accepted (admins only). */
export async function cancelInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc('bw_cancel_invitation', { p_invitation_id: invitationId });
  if (error) throw error;
  invitesChanged();
}

export type InviteToBandResult =
  /**
   * The person already has an account: they see the invite in the app, and
   * (Dec 20 feedback 201) get the email too when `emailSent`.
   */
  | { kind: 'existing_user'; token: string | null; inviteUrl: string | null; emailSent: boolean; detailsSaved?: boolean; emailRecent?: boolean }
  /** New person: share `inviteUrl` (also emailed when `emailSent`). */
  | { kind: 'invited'; token: string; inviteUrl: string | null; emailSent: boolean; detailsSaved?: boolean; emailRecent?: boolean };

/** The person invited is already in the band (invite-member answers 409, 207). */
export class AlreadyInBandError extends UserError {
  constructor() {
    super(t('Already in this band'));
    this.name = 'AlreadyInBandError';
  }
}

/**
 * Dec 20 feedback 207: supabase-js turns every refusal of the function into
 * "Edge Function returned a non-2xx status code"; its JSON body (on
 * `error.context`, a Response) says why. Known answers become their own
 * error; the rest keep the HTTP status (and the hint of 180), so
 * `userMessage` words them, never the server's text.
 */
async function inviteFunctionError(error: unknown): Promise<unknown> {
  const e = error as { name?: string; context?: unknown } | null;
  // No answer at all: a connection problem, said as one.
  if (e?.name === 'FunctionsFetchError') return new Error('Failed to fetch');
  const ctx = e?.context as { status?: number; json?: () => Promise<unknown> } | undefined;
  if (!ctx || typeof ctx.json !== 'function') return error;
  const body = ((await ctx.json().catch(() => null)) ?? {}) as { error?: unknown; code?: unknown; hint?: unknown };
  const status = Number(ctx.status ?? 0);
  const text = typeof body.error === 'string' ? body.error : '';
  if (status === 409 && /already a member/i.test(text)) return new AlreadyInBandError();
  if (status === 400 && /invalid email/i.test(text)) return new UserError(t('Enter a valid email address.'));
  return { message: text, status, code: typeof body.code === 'string' ? body.code : undefined, hint: body.hint };
}

/**
 * Invites someone to a band (admins only, enforced by the `invite-member`
 * edge function). Everyone invited gets an email with the invite link; the
 * result says whether it really went (Dec 20 feedback 199, 200, 201).
 * A refusal throws an error to word with `userMessage` (AlreadyInBandError
 * when they are in the band already).
 */
export async function inviteToBand(input: {
  bandId: string;
  /** Either an email, or the id of an existing user from member search. */
  email?: string;
  userId?: string;
  /** "Send again" for an invite of the band's list whose address is hidden (232). */
  invitationId?: string;
  role?: 'admin' | 'member';
  inviterName?: string;
  /** 220: what the admin typed for them; they join with it (migration 293). */
  inviteeName?: string;
  inviteeInstrument?: string;
}): Promise<InviteToBandResult> {
  const { data, error } = await supabase.functions.invoke('invite-member', {
    body: {
      bandId: input.bandId,
      email: input.email,
      userId: input.userId,
      invitationId: input.invitationId,
      // Renewed by its id, the server keeps the invite's own role (review L3).
      role: input.role ?? (input.invitationId ? undefined : 'member'),
      ...(input.inviteeName?.trim() ? { inviteeName: input.inviteeName.trim() } : {}),
      ...(input.inviteeInstrument?.trim() ? { inviteeInstrument: input.inviteeInstrument.trim() } : {}),
    },
  });
  if (error) throw await inviteFunctionError(error);
  if (!data?.success) throw new Error(data?.error || 'Could not send the invite');
  invitesChanged();

  const token: string | null = typeof data.token === 'string' ? data.token : null;
  const inviteUrl: string | null = data.inviteUrl ?? null;
  const detailsSaved: boolean | undefined = typeof data.detailsSaved === 'boolean' ? data.detailsSaved : undefined;
  // The email goes for every invite with a link. The server reads the address
  // from the invitation (by token), so an account's hidden address, or an
  // invite sent again by its id, gets it too. emailSent is only true when it
  // went: a refusal (sent minutes ago, email off, no connection) is not "sent".
  let emailSent = false;
  // send-email refuses a second email within 10 minutes (429): it went, minutes ago (review L2).
  let emailRecent = false;
  if (inviteUrl && token) {
    const { success, error: emailError } = await sendOnboardingInviteEmail(
      input.bandId,
      input.email ?? '',
      data.bandName ?? '',
      input.inviterName ?? 'A bandmate',
      inviteUrl,
      input.role === 'admin' ? 'Admin' : 'Musician',
      token
    );
    emailSent = success;
    emailRecent = !success && (emailError as { context?: { status?: number } } | null)?.context?.status === 429;
  }
  const extra = { ...(detailsSaved === undefined ? {} : { detailsSaved }), ...(emailRecent ? { emailRecent } : {}) };
  if (data.userExists) return { kind: 'existing_user', token, inviteUrl, emailSent, ...extra };
  return { kind: 'invited', token: token ?? '', inviteUrl, emailSent, ...extra };
}

/**
 * 220: the name and instrument the admin typed for this invite (migration
 * 293), read with its token. Null when there are none or the read fails (the
 * form then just starts empty).
 */
export async function inviteDetails(token: string): Promise<{ name: string | null; instrument: string | null } | null> {
  const { data, error } = await supabase.rpc('bw_invite_details', { p_token: token });
  if (error || !data || typeof data !== 'object') return null;
  const d = data as { name?: unknown; instrument?: unknown };
  const name = typeof d.name === 'string' && d.name.trim() ? d.name.trim() : null;
  const instrument = typeof d.instrument === 'string' && d.instrument.trim() ? d.instrument.trim() : null;
  return name || instrument ? { name, instrument } : null;
}
