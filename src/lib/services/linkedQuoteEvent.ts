import { supabase } from '@/lib/supabase';
import { contactsOverGig, type Reach } from '@/lib/quoteContacts';
import { updateEvent } from '@/lib/services/events';
import { tellPriceSaved } from '@/lib/paidAmount';
import { dateName } from '@/lib/i18n';

/**
 * A hold, as bw_event_is_quote (111) counts one for a quote's event: any
 * status but confirmed or completed, none included ('tentative', 'quoted',
 * 'quote', which 264 writes back on an undone confirmation, ...).
 */
const HOLD = 'status.is.null,status.not.in.(confirmed,completed)';

const hhmm = (v: unknown) => (v ? String(v).slice(0, 5) : '');

/**
 * The event of a quote edited from it (AuthenticatedApp's linked-quote save).
 * Title, place, client and fee always follow the quote; the day and times
 * only while the gig is still a hold. A gig another admin confirmed meanwhile
 * keeps them: moving it would ask everyone's yes again (258). The status is
 * checked in the write itself, so a confirmation between a read and a write
 * cannot slip through.
 *
 * One edit is one write (fourth review of 838eae09f): the hold's update
 * carries everything, and only when no hold matched is the confirmed gig
 * written without its day and times. The change-notify trigger fires once,
 * and nothing is ever half written.
 *
 * moved: the gig took the quote's day and times. heldBack: it kept a day or
 * time other than one the quote sets (the user is told; the client page will
 * not publish until they match). A day, start or end that the quote or the
 * gig leaves empty is no difference, the same rule as gigScheduleConflict
 * (quoteLinks.ts), which decides whether the client page publishes.
 */
export async function updateLinkedQuoteEvent(
  eventId: string,
  fields: Record<string, unknown>,
  when: { event_date: string | null | undefined; start_time: string | null; end_time: string | null },
  /** The client's email, phone and company follow the quote with it (lib/quoteContacts). */
  client?: { quoteId: string; now: Reach; before: Reach },
): Promise<{ error: Error | null; moved: boolean; heldBack: boolean }> {
  let written = () => {};
  if (client) {
    try {
      const contacts = await contactsOverGig(eventId, client.quoteId, client.now, client.before);
      fields = { ...fields, ...contacts.patch };
      written = contacts.done;
    } catch (error) {
      return { error: error as Error, moved: false, heldBack: false };
    }
  }
  const schedule = { ...(when.event_date ? { event_date: when.event_date } : {}), start_time: when.start_time, end_time: when.end_time };
  const { data: held, error: holdErr } = await supabase
    .from('events')
    .update({ ...fields, ...schedule })
    .eq('id', eventId)
    .or(HOLD)
    .select('id');
  if (holdErr) return { error: holdErr as Error, moved: false, heldBack: false };
  if (Array.isArray(held) && held.length > 0) {
    written();
    // A deposit can be in before the gig is confirmed (updateEvent below says it by itself).
    if (fields.fee !== undefined) tellPriceSaved(eventId);
    return { error: null, moved: true, heldBack: false };
  }

  // Confirmed meanwhile: the rest follows the quote, the day and times stay.
  const { data: gig, error } = await updateEvent(eventId, fields as never);
  if (error) return { error, moved: false, heldBack: false };
  written();
  const g = (gig ?? {}) as { event_date?: string | null; date?: string | null; start_time?: string | null; time?: string | null; end_time?: string | null };
  // Read as getQuoteGigSchedule (quoteLinks.ts) reads it; an empty value on either side is no difference.
  const gigDate = g.event_date || g.date || '';
  const gigStart = g.start_time || g.time || '';
  const heldBack =
    (!!when.event_date && !!gigDate && String(gigDate).slice(0, 10) !== when.event_date.slice(0, 10)) ||
    (!!when.start_time && !!gigStart && hhmm(gigStart) !== hhmm(when.start_time)) ||
    (!!when.end_time && !!g.end_time && hhmm(g.end_time) !== hhmm(when.end_time));
  return { error: null, moved: false, heldBack };
}

type T = (key: string, vars?: Record<string, string | number>) => string;

/** A quote saved; `acceptedOn`: the client had said yes meanwhile, and only what they never see changed. */
export const quoteSavedWords = (acceptedOn: string | null | undefined, t: T): string =>
  acceptedOn ? t('Saved. The client accepted this quote on {day}.', { day: dateName(new Date(acceptedOn), { month: 'long', day: 'numeric' }) }) : t('Quote updated');

/** What the user is told after a quote edited from its event is saved. */
export function linkedQuoteSaveToast(
  r: { eventError: Error | null; lineupKept: boolean; heldBack: boolean; acceptedOn?: string },
  t: T,
): { message: string; type: 'success' | 'error' } {
  if (r.eventError) return { message: t('Quote updated, but the event was not: {error}', { error: r.eventError.message }), type: 'error' };
  if (r.lineupKept && r.heldBack) return { message: t('The gig was confirmed meanwhile: the quote is saved; the gig’s lineup, day and time stay.'), type: 'success' };
  if (r.lineupKept) return { message: t('The gig was confirmed meanwhile: the quote is saved, the gig’s lineup was not changed.'), type: 'success' };
  if (r.heldBack) return { message: t('The gig was confirmed meanwhile: its day and time stay.'), type: 'success' };
  return { message: quoteSavedWords(r.acceptedOn, t), type: 'success' };
}
