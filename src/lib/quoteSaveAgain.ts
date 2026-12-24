/**
 * A quote whose save reached the server while its answer was lost (weak signal, a venue's Wi-Fi):
 * the app said "Quote not saved", and the next Save made a second quote, with a second number and a
 * second date on the calendar. A new quote now has its id before it is sent (QuoteCreationWizard),
 * and a Save after one that failed looks for it first: found, it is brought up to what is typed now.
 */
import { supabase } from '@/lib/supabase';
import {
  appMusiciansToDb,
  changedQuoteLineup,
  dbQuoteToAppQuote,
  holdQuoteDate,
  quoteUpdateRecord,
  saveQuoteWithLineup,
  syncQuoteHoldEvent,
  type Quote,
  type QuoteMusician,
} from '@/lib/services/quotes';
import type { QuoteHoldMiss } from '@/lib/quoteSaveSteps';
import type { Quote as AppQuote } from '@/app/data/quotes';

export type SavedBefore =
  /** The earlier save never got there: save it as new. */
  | { quote: null; error: null }
  /** Not known (no answer), or it is there and what changed since could not be saved. Nothing was made twice. */
  | { quote: null; error: unknown }
  | { quote: Quote; error: null; eventId: string | null; miss: QuoteHoldMiss };

/** The server already has a quote with this id: the earlier save landed while this one was on its way. */
export const isSavedAlready = (error: unknown): boolean => {
  const e = error as { code?: string; message?: string; details?: string } | null;
  return e?.code === '23505' && /quotes_pkey|\(id\)=/.test(`${e.message ?? ''} ${e.details ?? ''}`);
};

export async function finishEarlierQuoteSave(quoteId: string, q: Partial<AppQuote>, bandId: string): Promise<SavedBefore> {
  const { data, error } = await supabase.from('quotes').select('*, musicians:quote_musicians(*)').eq('id', quoteId).maybeSingle();
  if (error) return { quote: null, error };
  if (!data) return { quote: null, error: null };
  const row = data as Quote & { musicians?: QuoteMusician[] };
  const linked = row.converted_to_event_id ?? null;
  // Sent or answered since, from another phone: it is saved, and theirs to change now.
  if (row.status !== 'draft') return { quote: row, error: null, eventId: linked, miss: null };

  const before = dbQuoteToAppQuote(row);
  // Its musicians go in after the quote itself: with the answer lost they may be missing.
  const saved = await saveQuoteWithLineup(quoteId, quoteUpdateRecord(q, bandId, before), changedQuoteLineup(q.musicians, before.musicians));
  if (saved.error || !saved.data) return { quote: null, error: saved.error ?? new Error('Quote not saved') };
  if (saved.lineupError) return { quote: null, error: saved.lineupError };

  // Written for a gig that was there already: that gig is not the quote's to change.
  if (q.eventId) return { quote: saved.data, error: null, eventId: linked ?? q.eventId, miss: null };
  const lineup = appMusiciansToDb(q.musicians);
  const held = await syncQuoteHoldEvent(quoteId, q, lineup, before.musicians?.map((m) => m.userId));
  if (held.data || held.confirmed) return { quote: saved.data, error: null, eventId: held.data ?? linked, miss: null };
  if (held.error) return { quote: saved.data, error: null, eventId: linked, miss: held.gigFound || linked ? 'lineup' : 'date' };
  if (!q.eventDate) return { quote: saved.data, error: null, eventId: null, miss: null };
  const now = await holdQuoteDate(quoteId, bandId, q, lineup);
  return { quote: saved.data, error: null, eventId: now.data, miss: now.error ? 'date' : now.lineupError ? 'lineup' : null };
}
