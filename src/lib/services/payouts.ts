/**
 * Payouts with how and when (plan F3, migration 207).
 *
 * event_members' money columns have no column grant: the database returns
 * them through SECURITY DEFINER functions, every row to the event's admins
 * and only the caller's own row to members. On a database that does not have
 * 207 yet the app keeps working as before (fees and the paid tick, no
 * method / date / note), like eventMemberMoney does for 071.
 */
import { getFormerBandMoney } from './formerMoney';
import { supabase } from '@/lib/supabase';
import { isCancelledStatus } from '@/lib/eventStatus';
import { PAYOUT_METHODS_207, asPayoutMethod, cleanPayoutNote, type PayoutDetails, type PayoutMethod, type StatementRow } from '@/lib/payouts';
import { getEventMemberMoney, isMissingRpc, markEventPaid, type EventMemberMoney } from './eventMemberMoney';

export interface EventMemberPayout extends EventMemberMoney {
  paid_method: PayoutMethod | null;
  paid_on: string | null;
  paid_note: string | null;
  /**
   * When the member confirmed the payout (221); null: not confirmed. On a
   * database before 221 it is the payout's own paid_at: paid was closed.
   */
  received_at: string | null;
  /** The member tapped "Received" (false: closed before 221, or by an admin). */
  received_by_member: boolean;
  /** An admin closed it after 30 days with no "Received" (221). */
  closed_by_admin: boolean;
}

/** A closed payout (bw_payout_receipts, 221): the member's "Received", or an admin's close after 30 days. */
export interface PayoutReceipt {
  event_id: string;
  user_id: string;
  received_at: string;
  by_member: boolean;
  by_admin: boolean;
}
const receipt = (r: any): PayoutReceipt | null =>
  r?.event_id && r?.user_id && r?.received_at
    ? { event_id: r.event_id, user_id: r.user_id, received_at: r.received_at, by_member: r.by_member === true, by_admin: r.by_admin === true }
    : null;

/** The client has not paid the gig in full: the shares are locked (221). */
export const SHARES_LOCKED = 'BW221';
export const isSharesLocked = (err: unknown): boolean => !!err && (err as { code?: string }).code === SHARES_LOCKED;
/** The payout was sent less than 30 days ago: an admin cannot close it yet (221). */
export const TOO_EARLY_TO_CLOSE = 'BW222';
export const isTooEarlyToClose = (err: unknown): boolean => !!err && (err as { code?: string }).code === TOO_EARLY_TO_CLOSE;
/** The musician flagged this payout as not arrived: it can't be closed as paid (261, Codex audit 12-17 02 #5). */
export const PAYOUT_FLAGGED_MISSING = 'BW223';
export const isPayoutFlaggedMissing = (err: unknown): boolean => !!err && (err as { code?: string }).code === PAYOUT_FLAGGED_MISSING;
const coded = (error: { message?: string; code?: string }): Error => Object.assign(new Error(error.message || ''), { code: error.code });

/** A payout row as the write functions return it. */
export interface PayoutStamp {
  user_id: string;
  paid_at: string | null;
  paid_method: PayoutMethod | null;
  paid_on: string | null;
  paid_note: string | null;
}

const day = (v: unknown): string | null => (typeof v === 'string' && v ? v.slice(0, 10) : null);
const stamp = (r: any): PayoutStamp => ({
  user_id: r.user_id,
  paid_at: r.paid_at ?? null,
  paid_method: asPayoutMethod(r.paid_method),
  paid_on: day(r.paid_on),
  paid_note: r.paid_note ?? null,
});
const noDetails = { paid_method: null, paid_on: null, paid_note: null } as const;

/**
 * The receipts the caller may see: every one of the events they manage,
 * their own elsewhere; `eventIds` null = all of their own.
 * `supported` is false on a database before 221.
 */
export async function getPayoutReceipts(
  eventIds: string[] | null,
): Promise<{ data: PayoutReceipt[]; error: Error | null; supported: boolean }> {
  if (eventIds && eventIds.length === 0) return { data: [], error: null, supported: true };
  const { data, error } = await supabase.rpc('bw_payout_receipts', { p_event_ids: eventIds });
  if (error && isMissingRpc(error)) return { data: [], error: null, supported: false };
  if (error) return { data: [], error: coded(error), supported: true };
  const rows: PayoutReceipt[] = [];
  for (const r of Array.isArray(data) ? (data as any[]) : []) {
    const got = receipt(r);
    if (got) rows.push(got);
  }
  return { data: rows, error: null, supported: true };
}

const receiptKey = (eventId: string, userId: string) => `${eventId}:${userId}`;

/**
 * Fee and payout rows of events, with method, date and note, and whether
 * the member confirmed (221). `detailsSupported` is false on a database
 * before 207, `receiptsSupported` on one before 221 (there a paid payout is
 * closed, as it was). A failed receipts lookup fails the whole read: "sent"
 * must never be shown as confirmed, nor the other way round.
 */
export async function getEventMemberPayouts(
  eventIds: string[],
): Promise<{ data: EventMemberPayout[]; error: Error | null; detailsSupported: boolean; receiptsSupported: boolean }> {
  if (eventIds.length === 0) return { data: [], error: null, detailsSupported: true, receiptsSupported: true };
  const [{ data, error }, receipts] = await Promise.all([
    supabase.rpc('bw_event_member_payouts', { p_event_ids: eventIds }),
    getPayoutReceipts(eventIds),
  ]);
  const closedAsPaid = (r: { paid_at: string | null }) => ({ received_at: r.paid_at, received_by_member: false, closed_by_admin: false });
  if (error && isMissingRpc(error)) {
    const old = await getEventMemberMoney(eventIds);
    return { data: old.data.map((r) => ({ ...r, ...noDetails, ...closedAsPaid(r) })), error: old.error, detailsSupported: false, receiptsSupported: false };
  }
  if (error) return { data: [], error: coded(error), detailsSupported: true, receiptsSupported: true };
  if (receipts.error) return { data: [], error: receipts.error, detailsSupported: true, receiptsSupported: true };
  const receiptOf = new Map(receipts.data.map((r) => [receiptKey(r.event_id, r.user_id), r]));
  const rows = (Array.isArray(data) ? data : []).map((r: any) => {
    const s = stamp(r);
    const got = receiptOf.get(receiptKey(r.event_id, r.user_id));
    return {
      event_id: r.event_id,
      fee: r.fee == null ? null : Number(r.fee),
      ...s,
      ...(receipts.supported
        ? { received_at: s.paid_at ? got?.received_at ?? null : null, received_by_member: !!s.paid_at && !!got?.by_member, closed_by_admin: !!s.paid_at && !!got?.by_admin }
        : closedAsPaid(s)),
    };
  });
  return { data: rows, error: null, detailsSupported: true, receiptsSupported: receipts.supported };
}

const detailArgs = (paid: boolean, d?: PayoutDetails | null) => ({
  p_method: paid ? d?.method ?? null : null,
  p_paid_on: paid ? d?.paidOn || null : null,
  p_note: paid ? cleanPayoutNote(d?.note) : null,
});

/** Admins: one musician paid (how, when, a note) or not paid. Marking again corrects the details. */
export async function setMemberPayout(
  eventId: string,
  userId: string,
  paid: boolean,
  details?: PayoutDetails | null,
): Promise<{ data: PayoutStamp | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_set_member_payout', {
    p_event_id: eventId,
    p_user_id: userId,
    p_paid: paid,
    ...detailArgs(paid, details),
  });
  if (error && isMissingRpc(error)) {
    const old = await supabase.rpc('bw_set_member_paid', { p_event_id: eventId, p_user_id: userId, p_paid: paid });
    if (old.error) return { data: null, error: coded(old.error) };
    const r = (Array.isArray(old.data) ? old.data[0] : old.data) as any;
    return { data: r ? { ...stamp(r), ...noDetails } : null, error: null };
  }
  if (error) return { data: null, error: coded(error) };
  const row = (Array.isArray(data) ? data[0] : data) as any;
  return { data: row ? stamp(row) : null, error: null };
}

/** Admins: everyone owed (confirmed, a fee above 0, unpaid: 186) paid with one method and date. */
export async function markEventPayouts(
  eventId: string,
  details?: PayoutDetails | null,
): Promise<{ data: PayoutStamp[]; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_mark_event_payouts', { p_event_id: eventId, ...detailArgs(true, details) });
  if (error && isMissingRpc(error)) {
    const old = await markEventPaid(eventId);
    return { data: old.data.map((r) => ({ ...stamp(r), ...noDetails })), error: old.error };
  }
  if (error) return { data: [], error: coded(error) };
  return { data: (Array.isArray(data) ? data : []).map(stamp), error: null };
}

/**
 * One musician's gigs in a period (the gigs the member stats count), by date.
 * An admin gets any musician of the band; a member only themselves.
 * `unavailable`: the database has no statements yet (before 207).
 */
export async function getMemberStatement(
  bandId: string,
  userId: string,
  from: string,
  to: string,
): Promise<{ data: StatementRow[]; error: Error | null; unavailable?: boolean }> {
  const { data, error } = await supabase.rpc('bw_member_statement', { p_band_id: bandId, p_user_id: userId, p_from: from, p_to: to });
  if (error && isMissingRpc(error)) return { data: [], error: null, unavailable: true };
  if (error) return { data: [], error: coded(error) };
  // Paid = the member confirmed (221). An admin gets every receipt of the gigs they manage: keep this musician's.
  const paidIds = (Array.isArray(data) ? (data as any[]) : []).filter((r) => r?.paid_at && r?.event_id).map((r) => r.event_id as string);
  const receipts = await getPayoutReceipts(paidIds);
  if (receipts.error) return { data: [], error: receipts.error };
  const own = new Map(receipts.data.filter((r) => r.user_id === userId).map((r) => [r.event_id, r]));
  // Final total audit #4: each fee in its gig's currency (events.currency is
  // readable by the band); a failed read fails the statement, never mixes.
  const eventIds = [...new Set((Array.isArray(data) ? (data as any[]) : []).map((r) => r?.event_id).filter(Boolean) as string[])];
  const currencyOf = new Map<string, string>();
  // 338: a fee paid on a gig cancelled later is on it too, and the row says so.
  const cancelled = new Set<string>();
  if (eventIds.length > 0) {
    // A hundred at a time: their ids are in the address, and years of gigs would not fit in one.
    const parts = await Promise.all(Array.from({ length: Math.ceil(eventIds.length / 100) }, (_, i) => supabase.from('events').select('id, currency, status').in('id', eventIds.slice(i * 100, i * 100 + 100))));
    const wrong = parts.find((p) => p.error);
    if (wrong?.error) return { data: [], error: new Error(wrong.error.message) };
    for (const e of parts.flatMap((p) => p.data ?? []) as { id: string; currency: string | null; status?: string | null }[]) {
      if (isCancelledStatus(e?.status)) cancelled.add(e.id);
      if (e?.id && /^[A-Za-z]{3}$/.test(String(e.currency || ''))) currencyOf.set(e.id, String(e.currency).toUpperCase());
    }
    // 353: out of the band its events aren't readable any more: currency and "cancelled" come with their own past pay.
    const read = new Set(parts.flatMap((p) => p.data ?? []).map((e: { id: string }) => e.id));
    if (eventIds.some((id) => !read.has(id))) {
      for (const g of (await getFormerBandMoney()).gigs) {
        if (g.cancelled) cancelled.add(g.eventId);
        if (/^[A-Za-z]{3}$/.test(g.currency)) currencyOf.set(g.eventId, g.currency.toUpperCase());
      }
    }
  }
  const rows: StatementRow[] = (Array.isArray(data) ? data : []).map((r: any) => ({
    eventId: r.event_id,
    title: r.title || '',
    date: day(r.event_date) || '',
    venue: r.venue || null,
    fee: Number(r.fee) || 0,
    paidAt: r.paid_at ?? null,
    method: asPayoutMethod(r.paid_method),
    paidOn: day(r.paid_on),
    note: r.paid_note ?? null,
    // Before 221 there are no receipts: left out, the payout reads as paid.
    ...(receipts.supported ? { receivedAt: r.paid_at ? own.get(r.event_id)?.received_at ?? null : null } : {}),
    ...(r.paid_at && own.get(r.event_id)?.by_admin ? { closedByAdmin: true } : {}),
    ...(currencyOf.has(r.event_id) ? { currency: currencyOf.get(r.event_id) } : {}),
    ...(cancelled.has(r.event_id) ? { cancelled: true } : {}),
  }));
  return { data: rows, error: null };
}

// ------------------------------------------------------------------ M1 (221)

/** A method a database before 221 would refuse is recorded without one. */
const for207 = (d?: PayoutDetails | null): PayoutDetails | null | undefined =>
  d && d.method && !PAYOUT_METHODS_207.includes(d.method) ? { ...d, method: null } : d;

/**
 * Admins: one musician paid (sent), or the details of a payout already sent
 * corrected. Refused with SHARES_LOCKED (see isSharesLocked) while the
 * client has not paid the gig in full. Before 221: 207's function, no lock.
 */
export async function payMember(
  eventId: string,
  userId: string,
  details?: PayoutDetails | null,
): Promise<{ data: PayoutStamp | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_pay_member', { p_event_id: eventId, p_user_id: userId, ...detailArgs(true, details) });
  if (error && isMissingRpc(error)) return setMemberPayout(eventId, userId, true, for207(details));
  if (error) return { data: null, error: coded(error) };
  const row = (Array.isArray(data) ? data[0] : data) as any;
  return { data: row ? stamp(row) : null, error: null };
}

/** Admins: everyone owed paid (sent) with one method and date. Locked like payMember. */
export async function payEventMembers(
  eventId: string,
  details?: PayoutDetails | null,
): Promise<{ data: PayoutStamp[]; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_pay_event_members', { p_event_id: eventId, ...detailArgs(true, details) });
  if (error && isMissingRpc(error)) return markEventPayouts(eventId, for207(details));
  if (error) return { data: [], error: coded(error) };
  return { data: (Array.isArray(data) ? data : []).map(stamp), error: null };
}

/** The member: "Received", for their own payout of this gig. Confirming twice changes nothing. */
export async function confirmPayoutReceived(eventId: string): Promise<{ data: PayoutReceipt | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_confirm_payout_received', { p_event_id: eventId });
  if (error) return { data: null, error: coded(error) };
  return { data: receipt(Array.isArray(data) ? data[0] : data), error: null };
}

/** The member's "Received" is too old to undo (281). */
export const TOO_LATE_TO_UNDO = 'BW224';
/**
 * What an undo of "Received" came to (review 12-21):
 * - 'done': undone, or (on a Try again) nothing of theirs is left to undo,
 *   because the first tap reached the server and only its answer was lost;
 * - 'refused': too late (BW224), no receipt of theirs (P0002), signed out (42501), or a database
 *   before 281: only an admin can fix it, a retry never would;
 * - 'retry': it didn't reach the server: Try again.
 */
export type UndoOutcome = 'done' | 'refused' | 'retry';
export function undoOutcome(err: unknown, retry = false): UndoOutcome {
  if (!err) return 'done';
  const e = err as { code?: string; message?: string };
  if (isMissingRpc(e)) return 'refused';
  if (e.code === 'P0002') return retry ? 'done' : 'refused';
  if (e.code === TOO_LATE_TO_UNDO) return 'refused';
  // Signed out (42501): a retry can't work until they sign in again.
  if (e.code === '42501') return 'refused';
  return 'retry';
}

/**
 * The member: undo their own "Received" of this gig, right after tapping it
 * (12-20 #176, migration 281): the payout reads "sent" again. The server
 * refuses another person's, an admin's close, and a tap older than 10
 * minutes (TOO_LATE_TO_UNDO).
 */
export async function undoPayoutReceived(eventId: string): Promise<{ error: Error | null }> {
  const { error } = await supabase.rpc('bw_undo_payout_received', { p_event_id: eventId });
  return { error: error ? coded(error) : null };
}

/**
 * Admins: close a payout that was sent 30 days ago or more and that the
 * musician never confirmed. It then counts as paid, recorded as closed by
 * an admin. Sooner than that the server refuses (see isTooEarlyToClose).
 * A payout the musician already confirmed comes back as it is.
 */
export async function closeUnconfirmedPayout(eventId: string, userId: string): Promise<{ data: PayoutReceipt | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_close_unconfirmed_payout', { p_event_id: eventId, p_user_id: userId });
  if (error) return { data: null, error: coded(error) };
  return { data: receipt(Array.isArray(data) ? data[0] : data), error: null };
}

/** How a person wants to be paid: the method and where to send it (none for cash and check). */
export interface PayoutPref {
  method: PayoutMethod;
  handle: string | null;
}

const pref = (r: any): PayoutPref | null => {
  const method = asPayoutMethod(r?.method);
  return method ? { method, handle: typeof r?.handle === 'string' && r.handle.trim() ? r.handle : null } : null;
};
/** The table is not there yet (before 221). */
export const isMissingTable = (err: { code?: string; message?: string } | null): boolean =>
  !!err && (err.code === '42P01' || err.code === 'PGRST205' || /could not find the table|does not exist/i.test(err.message || ''));

/**
 * The signed-in person's own preference. The table gives a person only
 * their own row (RLS); `userId` keeps the query to one row anyway.
 * `supported` is false on a database before 221.
 */
export async function getMyPayoutPref(userId: string): Promise<{ data: PayoutPref | null; error: Error | null; supported: boolean }> {
  const { data, error } = await supabase.from('member_payout_prefs').select('method, handle').eq('user_id', userId).maybeSingle();
  if (error && isMissingTable(error)) return { data: null, error: null, supported: false };
  if (error) return { data: null, error: coded(error), supported: true };
  return { data: data ? pref(data) : null, error: null, supported: true };
}

/** Saves the signed-in person's preference; `null` removes it. */
export async function setMyPayoutPref(next: PayoutPref | null): Promise<{ data: PayoutPref | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_set_my_payout_pref', { p_method: next?.method ?? null, p_handle: next?.handle ?? null });
  if (error) return { data: null, error: coded(error) };
  const r = (Array.isArray(data) ? data[0] : data) as any;
  return { data: r ? pref(r) : null, error: null };
}

/**
 * Who manages a band gig: how its lineup wants to be paid, by user id.
 * Anyone else, and any database before 221, gets nothing.
 */
export async function getEventPayoutPrefs(eventId: string): Promise<{ data: Record<string, PayoutPref>; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_event_payout_prefs', { p_event_id: eventId });
  if (error && isMissingRpc(error)) return { data: {}, error: null };
  if (error) return { data: {}, error: coded(error) };
  const out: Record<string, PayoutPref> = {};
  for (const r of Array.isArray(data) ? (data as any[]) : []) {
    const p = pref(r);
    if (p && r?.user_id) out[r.user_id] = p;
  }
  return { data: out, error: null };
}

// ------------------------------------------------------------------ 254

/** Who sent a payout, and the member's "I haven't received this" (254). */
export interface PayoutNote {
  eventId: string;
  userId: string;
  paidBy: string | null;
  paidByName: string | null;
  flaggedAt: string | null;
  flagNote: string | null;
}

/**
 * The notes of some gigs: a member gets only their own rows, an admin every
 * row of the gigs they manage. `supported: false` on a database before 254
 * (no sender, no "I haven't received this").
 */
export async function getPayoutNotes(eventIds: string[]): Promise<{ data: PayoutNote[]; error: Error | null; supported: boolean }> {
  if (eventIds.length === 0) return { data: [], error: null, supported: true };
  const { data, error } = await supabase.rpc('bw_payout_notes', { p_event_ids: eventIds });
  if (error && isMissingRpc(error)) return { data: [], error: null, supported: false };
  if (error) return { data: [], error: coded(error), supported: true };
  const rows = (Array.isArray(data) ? (data as any[]) : [])
    .filter((r) => r?.event_id && r?.user_id)
    .map((r) => ({
      eventId: String(r.event_id),
      userId: String(r.user_id),
      paidBy: r.paid_by ?? null,
      paidByName: r.paid_by_name ?? null,
      flaggedAt: r.flagged_at ?? null,
      flagNote: r.flag_note ?? null,
    }));
  return { data: rows, error: null, supported: true };
}

/** "I haven't received this": the member's own payout of a gig already played; the admins are told. */
export async function flagPayout(eventId: string, note?: string | null): Promise<{ flaggedAt: string | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_flag_payout', { p_event_id: eventId, p_note: (note || '').trim() || null });
  if (error) return { flaggedAt: null, error: coded(error) };
  return { flaggedAt: typeof data === 'string' ? data : new Date().toISOString(), error: null };
}
