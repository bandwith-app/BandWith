/**
 * 12-20 #160: a new quote is saved in steps: the date on hold (a tentative
 * event), its lineup, then the quote. "Quote saved" says only what was
 * saved: a date that is not held, or a lineup not added to it, is named, with
 * Try again (which redoes only that step).
 */
import { supabase } from '@/lib/supabase';
import { createEvent } from '@/lib/services/events';
import { saveEventLineup, type LineupRow } from '@/lib/services/eventMemberMoney';
import { clearQuoteHoldFailed, holdEventId } from '@/lib/quoteHoldFailed';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** What did not go through: the date on hold, or only its lineup. */
export type QuoteHoldMiss = 'date' | 'lineup' | null;

export function savedQuoteMessage(number: string, miss: QuoteHoldMiss, t: T): { message: string; type: 'success' | 'error' } {
  if (miss === 'date') return { message: t('Quote {number} saved. Date: not held yet.', { number }), type: 'error' };
  if (miss === 'lineup') return { message: t('Quote {number} saved. Lineup: not added to the date yet.', { number }), type: 'error' };
  return { message: t('Quote {number} saved', { number }), type: 'success' };
}

/**
 * The tentative gig that holds a quote's date. Its id is the quote's own (holdEventId): an earlier
 * try that reached the server with its reply lost is found, and brought to what is wanted now.
 */
export async function makeHoldEvent(quoteId: string, event: Record<string, unknown>): Promise<{ id: string | null; error: unknown }> {
  const id = holdEventId(quoteId);
  const { data, error } = await createEvent({ ...event, id } as Parameters<typeof createEvent>[0]);
  if (data?.id) return { id: data.id, error: null };
  if ((error as { code?: string } | null)?.code !== '23505') return { id: null, error: error || new Error('Event not created') };
  const { id: _id, band_id: _band, ...wanted } = event;
  const { data: found, error: upErr } = await supabase.from('events').update(wanted).eq('id', id).eq('status', 'tentative').select('id');
  return Array.isArray(found) && found.length > 0 ? { id, error: null } : { id: null, error: upErr || error };
}

/**
 * Points the quote at the gig holding its date, only if no gig holds it yet (two ways to hold it,
 * Try again and the next save, may run at once). `eventId`: the gig the quote points at in the end;
 * null when it could not be linked (`error`: why). A gig its quote doesn't point at is taken back.
 */
export async function linkHoldEvent(quoteId: string, eventId: string): Promise<{ eventId: string | null; error: unknown }> {
  // .select(): a write that RLS or a deleted quote turned into a no-op returns no error and no row: not "Date held".
  const { data: linked, error } = await supabase
    .from('quotes')
    .update({ converted_to_event_id: eventId })
    .eq('id', quoteId)
    .is('converted_to_event_id', null)
    .select('id');
  if (!error && Array.isArray(linked) && linked.length > 0) return { eventId, error: null };
  const { data: now } = await supabase.from('quotes').select('converted_to_event_id').eq('id', quoteId).maybeSingle();
  const holding = (now as { converted_to_event_id?: string | null } | null)?.converted_to_event_id ?? null;
  if (holding === eventId) return { eventId, error: null };
  await Promise.resolve(supabase.from('events').delete().eq('id', eventId)).catch(() => {});
  return { eventId: holding, error: holding ? null : error };
}

/**
 * Try again: the step that did not go through. 'date': the hold is created,
 * its lineup added and the quote pointed at it; 'lineup': the lineup only.
 * Returns what is still missing (null: all done) and the hold's id.
 */
export async function retryQuoteHold(
  quoteId: string,
  miss: Exclude<QuoteHoldMiss, null>,
  hold: { event: Record<string, unknown>; lineup: LineupRow[]; eventId?: string | null },
): Promise<{ miss: QuoteHoldMiss; eventId: string | null }> {
  if (miss === 'lineup' && hold.eventId) {
    const { error } = await saveEventLineup(hold.eventId, hold.lineup);
    return { miss: error ? 'lineup' : null, eventId: hold.eventId };
  }
  const { id } = await makeHoldEvent(quoteId, hold.event);
  if (!id) return { miss: 'date', eventId: null };
  const { eventId } = await linkHoldEvent(quoteId, id);
  if (!eventId) return { miss: 'date', eventId: null };
  // Held: the next save has nothing left to hold (a gig the user removes later never comes back).
  clearQuoteHoldFailed(quoteId);
  // Held meanwhile by the quote's own save, with its lineup.
  if (eventId !== id) return { miss: null, eventId };
  if (hold.lineup.length > 0) {
    const { error: lineupErr } = await saveEventLineup(eventId, hold.lineup);
    if (lineupErr) return { miss: 'lineup', eventId };
  }
  return { miss: null, eventId };
}
