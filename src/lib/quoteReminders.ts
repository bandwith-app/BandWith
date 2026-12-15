import { supabase } from '@/lib/supabase';
import { DATE_HOLDS_CHANGED } from '@/lib/dateHolds';

/**
 * A quote accepted (migration 246): the cards Home keeps until they are
 * dealt with.
 *  - 'create_gig' (admins): "Quote accepted – create the gig", until the gig
 *    made from the quote is confirmed, or the quote is no longer accepted.
 *  - 'date_confirmed' (members): "Date confirmed" with the day, the time and
 *    the place only (never the client or money), until they tap Got it
 *    (stored per account, so every device agrees), the date ends, or the
 *    quote is no longer accepted. An acked one is still listed: Home drops
 *    the "Possible gig" row of the same date.
 * Everything comes from bw_my_quote_reminders(); "Got it" is
 * bw_quote_reminder_ack(quote).
 */

export type QuoteReminderKind = 'create_gig' | 'date_confirmed';

export interface QuoteReminder {
  kind: QuoteReminderKind;
  quoteId: string;
  bandId: string;
  bandName: string;
  /** The gig (or the quote's tentative event); null when there is none yet. */
  eventId: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  venueName: string | null;
  venueCity: string | null;
  /** Admins only (null for members). */
  clientName: string | null;
  title: string | null;
  acked: boolean;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = str(v);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

export function toQuoteReminder(row: Record<string, unknown>): QuoteReminder | null {
  const kind = row.kind === 'create_gig' || row.kind === 'date_confirmed' ? row.kind : null;
  const quoteId = str(row.quote_id);
  if (!kind || !quoteId) return null;
  const date = day(row.event_date);
  // A member's card is about a day: without one there is nothing to show.
  if (kind === 'date_confirmed' && !date) return null;
  const member = kind === 'date_confirmed';
  return {
    kind,
    quoteId,
    bandId: str(row.band_id) ?? '',
    bandName: str(row.band_name) ?? '',
    eventId: str(row.event_id),
    date,
    startTime: str(row.start_time),
    endTime: str(row.end_time),
    venueName: str(row.venue_name),
    venueCity: str(row.venue_city),
    // Never shown to a member, even if a server sent it.
    clientName: member ? null : str(row.client_name),
    title: member ? null : str(row.title),
    acked: row.acked === true,
  };
}

const isMissingRpc = (error: { code?: string; message?: string } | null | undefined): boolean =>
  !!error && (error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message || ''));

/** Both kinds for this account, across its bands. A database before 246: none. */
export async function fetchMyQuoteReminders(): Promise<{ data: QuoteReminder[]; error: string | null }> {
  const { data, error } = await supabase.rpc('bw_my_quote_reminders');
  if (error) return { data: [], error: isMissingRpc(error) ? null : error.message || 'error' };
  const rows = Array.isArray(data) ? data : [];
  return { data: rows.map((r) => toQuoteReminder(r as Record<string, unknown>)).filter((r): r is QuoteReminder => !!r), error: null };
}

/** "Got it" on a member's card. Every list on screen reloads after it. */
export async function ackQuoteReminder(quoteId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('bw_quote_reminder_ack', { p_quote_id: quoteId });
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(DATE_HOLDS_CHANGED));
  return { error: error ? error.message || 'error' : null };
}

/** The cards Home shows: members' not acked yet; admins' of the band on screen (its quotes open there). */
export function shownReminders(reminders: QuoteReminder[] | null | undefined, bandId: string | null | undefined): QuoteReminder[] {
  return (reminders ?? []).filter((r) => (r.kind === 'date_confirmed' ? !r.acked : !!bandId && r.bandId === bandId));
}

/** Events whose date is confirmed for this member: their "Possible gig" row is not shown any more. */
export function confirmedEventIds(reminders: QuoteReminder[] | null | undefined): Set<string> {
  return new Set((reminders ?? []).filter((r) => r.kind === 'date_confirmed' && r.eventId).map((r) => r.eventId as string));
}
