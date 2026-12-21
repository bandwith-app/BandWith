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
  const isQuote = String(ev.status ?? '').toUpperCase() === 'QUOTE';
  // Found first: once the date is gone, its link to the quote is gone too.
  let quoteIds: string[] = [];
  if (isQuote) {
    const linkFilter = `converted_to_event_id.eq.${ev.eventId}${ev.quoteId ? `,id.eq.${ev.quoteId}` : ''}`;
    const { data } = await supabase.from('quotes').select('id').or(linkFilter);
    quoteIds = ((data as { id: string }[] | null) ?? []).map((r) => r.id);
    if (!quoteIds.length && ev.quoteId) quoteIds = [ev.quoteId];
  }

  const { data: deleted, error } = await supabase.from('events').delete().eq('id', ev.eventId).select('id');
  if (error) throw error;
  if (!(deleted as unknown[] | null)?.length) throw new EventNotDeleted();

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
