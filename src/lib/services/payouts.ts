/**
 * Payouts with how and when (plan F3, migration 207).
 *
 * event_members' money columns have no column grant: the database returns
 * them through SECURITY DEFINER functions, every row to the event's admins
 * and only the caller's own row to members. On a database that does not have
 * 207 yet the app keeps working as before (fees and the paid tick, no
 * method / date / note), like eventMemberMoney does for 071.
 */
import { supabase } from '@/lib/supabase';
import { asPayoutMethod, cleanPayoutNote, type PayoutDetails, type PayoutMethod, type StatementRow } from '@/lib/payouts';
import { getEventMemberMoney, isMissingRpc, markEventPaid, type EventMemberMoney } from './eventMemberMoney';

export interface EventMemberPayout extends EventMemberMoney {
  paid_method: PayoutMethod | null;
  paid_on: string | null;
  paid_note: string | null;
}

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
 * Fee and payout rows of events, with method, date and note.
 * `detailsSupported` is false on a database before 207.
 */
export async function getEventMemberPayouts(
  eventIds: string[],
): Promise<{ data: EventMemberPayout[]; error: Error | null; detailsSupported: boolean }> {
  if (eventIds.length === 0) return { data: [], error: null, detailsSupported: true };
  const { data, error } = await supabase.rpc('bw_event_member_payouts', { p_event_ids: eventIds });
  if (error && isMissingRpc(error)) {
    const old = await getEventMemberMoney(eventIds);
    return { data: old.data.map((r) => ({ ...r, ...noDetails })), error: old.error, detailsSupported: false };
  }
  if (error) return { data: [], error: new Error(error.message), detailsSupported: true };
  const rows = (Array.isArray(data) ? data : []).map((r: any) => ({
    event_id: r.event_id,
    fee: r.fee == null ? null : Number(r.fee),
    ...stamp(r),
  }));
  return { data: rows, error: null, detailsSupported: true };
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
    if (old.error) return { data: null, error: new Error(old.error.message) };
    const r = (Array.isArray(old.data) ? old.data[0] : old.data) as any;
    return { data: r ? { ...stamp(r), ...noDetails } : null, error: null };
  }
  if (error) return { data: null, error: new Error(error.message) };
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
  if (error) return { data: [], error: new Error(error.message) };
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
  if (error) return { data: [], error: new Error(error.message) };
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
  }));
  return { data: rows, error: null };
}
