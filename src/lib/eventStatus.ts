/**
 * How an `events` row reads in the app: gig, quote, rehearsal, draft.
 *
 * Review B1 (#75): a cancelled gig made from a quote still has quote_id set.
 * `cancelled` is checked BEFORE quote_id everywhere (the server says the same:
 * bw_event_quote_private is false for a cancelled row): it is the gig, never a
 * quote, so it keeps its cancelled card, members still see it, and Delete
 * never reads "Delete this quote".
 */
import type { EventStatus } from '@/app/data/events';

interface StatusRow {
  status?: string | null;
  event_type?: string | null;
  quote_id?: string | null;
}

const statusOf = (row: StatusRow) => String(row.status ?? '').trim().toLowerCase();

export const isCancelledStatus = (status?: string | null): boolean => ['cancelled', 'canceled'].includes(String(status ?? '').trim().toLowerCase());

/**
 * A cancelled gig, as an app item (`cancelled`) or an `events` row (status).
 * Re-review M2: everywhere it shows (calendar, day, search, past events, chat
 * pick) it reads CANCELLED, with the neutral mark: never Draft, never the
 * quote colour.
 */
export function isCancelledGig(e: { cancelled?: boolean; status?: string | null; eventType?: string | null; event_type?: string | null }): boolean {
  if (statusOf(e) === 'rehearsal' || (e.eventType || e.event_type) === 'rehearsal') return false;
  return !!e.cancelled || isCancelledStatus(e.status);
}

/** An `events` row that is a date still a quote (not a gig, not a cancelled gig). */
export function isQuoteRow(row: StatusRow): boolean {
  const s = statusOf(row);
  if (isCancelledStatus(s)) return false;
  if (s === 'confirmed' || s === 'completed') return false;
  return !!row.quote_id || String(row.event_type ?? '') === 'quote' || ['tentative', 'quoted', 'quote'].includes(s);
}

export function mapEventStatus(event: StatusRow): EventStatus {
  // event_type is the primary classifier
  if (event.event_type === 'rehearsal') return 'REHEARSAL';
  const s = statusOf(event);
  if (s === 'confirmed' || s === 'completed') return 'CONFIRMED';
  // A cancelled gig is the gig (shown cancelled), also when it has a quote_id.
  if (isCancelledStatus(s)) return 'DRAFT';
  if (isQuoteRow(event)) return 'QUOTE';
  // Fall back to event status for legacy events
  if (s === 'draft') return 'DRAFT';
  return 'CONFIRMED';
}
