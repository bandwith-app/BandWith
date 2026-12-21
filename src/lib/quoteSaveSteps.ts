/**
 * 12-20 #160: a new quote is saved in steps: the date on hold (a tentative
 * event), its lineup, then the quote. "Quote saved" says only what was
 * saved: a date that is not held, or a lineup not added to it, is named, with
 * Try again (which redoes only that step).
 */
import { supabase } from '@/lib/supabase';
import { createEvent } from '@/lib/services/events';
import { saveEventLineup, type LineupRow } from '@/lib/services/eventMemberMoney';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** What did not go through: the date on hold, or only its lineup. */
export type QuoteHoldMiss = 'date' | 'lineup' | null;

export function savedQuoteMessage(number: string, miss: QuoteHoldMiss, t: T): { message: string; type: 'success' | 'error' } {
  if (miss === 'date') return { message: t('Quote {number} saved. Date: not held yet.', { number }), type: 'error' };
  if (miss === 'lineup') return { message: t('Quote {number} saved. Lineup: not added to the date yet.', { number }), type: 'error' };
  return { message: t('Quote {number} saved', { number }), type: 'success' };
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
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : undefined;
  const { data: ev, error } = await createEvent({ ...hold.event, ...(id ? { id } : {}) } as Parameters<typeof createEvent>[0]);
  if (error || !ev?.id) return { miss: 'date', eventId: null };
  // .select(): a write that RLS or a deleted quote turned into a no-op returns no error and no row: not "Date held".
  const { data: linked, error: linkErr } = await supabase.from('quotes').update({ converted_to_event_id: ev.id }).eq('id', quoteId).select('id');
  if (linkErr || !linked || linked.length === 0) {
    // A hold its quote doesn't point at holds the date for nothing: taken back.
    await Promise.resolve(supabase.from('events').delete().eq('id', ev.id)).catch(() => {});
    return { miss: 'date', eventId: null };
  }
  if (hold.lineup.length > 0) {
    const { error: lineupErr } = await saveEventLineup(ev.id, hold.lineup);
    if (lineupErr) return { miss: 'lineup', eventId: ev.id };
  }
  return { miss: null, eventId: ev.id };
}
