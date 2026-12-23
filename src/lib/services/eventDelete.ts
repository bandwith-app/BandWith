/**
 * Deleting a band's date (gig, rehearsal, a date still a quote).
 *
 * Dec 20 feedback #114: a date that is still a quote takes its quote with it.
 * The quote is found BEFORE the date goes (its converted_to_event_id link is
 * cleared when the event is deleted, ON DELETE SET NULL), then deleted by id
 * with the rows read back: an error, or 0 rows (a refused write), leaves the
 * quote in Quotes and the caller is told which one, so the app can say so and
 * offer Try again / Open the quote instead of "Event deleted".
 */
import { supabase } from '@/lib/supabase';
import { chatsGone } from '@/lib/chatsGone';
import { t } from '@/lib/i18n';
import { UserError } from '@/lib/userError';
import { deleteSetlist } from './songs';

export interface DeletableEvent {
  eventId: string;
  /** The app's status: 'QUOTE' for a date still a quote. */
  status?: string | null;
  quoteId?: string | null;
  setlistId?: string | null;
}

export interface DeleteEventResult {
  /** The quote that could not be deleted with its date, still in Quotes. */
  quoteLeft: string | null;
}

/** The refusal the app shows when the date itself is not deleted (RLS: admins only). */
export class EventNotDeleted extends UserError {
  constructor() {
    super(t('Only band admins can delete this event.'));
    this.name = 'EventNotDeleted';
  }
}

/** Deletes these quotes; returns the ids still there (an error, or rows not deleted). */
export async function deleteLinkedQuotes(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  try {
    const { data, error } = await supabase.from('quotes').delete().in('id', ids).select('id');
    if (error) return ids;
    const gone = new Set(((data as { id: string }[] | null) ?? []).map((r) => r.id));
    return ids.filter((id) => !gone.has(id));
  } catch {
    return ids;
  }
}

/**
 * Deletes a band's date. Throws when the date is not deleted (an error, or 0
 * rows: not an admin). The date's quote goes too when the date is still a
 * quote; a gig keeps its quote as a record (its link is cleared with it).
 */
export async function deleteBandEvent(ev: DeletableEvent): Promise<DeleteEventResult> {
  let isQuote = String(ev.status ?? '').toUpperCase() === 'QUOTE';
  if (isQuote) {
    // Review B1: "Delete this quote" never deletes a gig. A date that is or was a
    // confirmed / completed / cancelled gig keeps its quote, whatever the app says.
    const { data: row, error: statusError } = await supabase.from('events').select('status').eq('id', ev.eventId);
    // Re-review L1: a failed read is not "still a quote". Nothing is deleted.
    if (statusError) throw statusError;
    const dbStatus = String((row as { status?: string }[] | null)?.[0]?.status ?? '').toLowerCase();
    if (['confirmed', 'completed', 'cancelled', 'canceled'].includes(dbStatus)) isQuote = false;
  }
  // Found first: once the date is gone, its link to the quote is gone too.
  let quoteIds: string[] = [];
  if (isQuote) {
    const linkFilter = `converted_to_event_id.eq.${ev.eventId}${ev.quoteId ? `,id.eq.${ev.quoteId}` : ''}`;
    const { data, error: readError } = await supabase.from('quotes').select('id').or(linkFilter);
    // Review M3: a failed read is not "no quote". Nothing is deleted.
    if (readError) throw readError;
    quoteIds = ((data as { id: string }[] | null) ?? []).map((r) => r.id);
    if (!quoteIds.length && ev.quoteId) quoteIds = [ev.quoteId];
  }

  const { data: deleted, error } = await supabase.from('events').delete().eq('id', ev.eventId).select('id');
  if (error) throw error;
  if (!(deleted as unknown[] | null)?.length) throw new EventNotDeleted();
  chatsGone({ eventIds: [ev.eventId] });

  let quoteLeft: string | null = null;
  if (isQuote) {
    const left = await deleteLinkedQuotes(quoteIds);
    quoteLeft = left[0] ?? null;
  } else {
    await supabase.from('quotes').update({ converted_to_event_id: null }).eq('converted_to_event_id', ev.eventId);
  }

  // Every gig and rehearsal gets its own setlist when it is saved: drop it
  // with the event (unless another event still uses it), so it does not
  // linger in the band's setlists and the wizard's saved setlists.
  if (ev.setlistId) {
    try {
      const { data: others } = await supabase.from('events').select('id').eq('setlist_id', ev.setlistId).limit(1);
      if (others && (others as unknown[]).length === 0) await deleteSetlist(ev.setlistId);
    } catch (setlistErr) {
      console.warn('[deleteBandEvent] Setlist cleanup failed:', setlistErr);
    }
  }
  return { quoteLeft };
}
