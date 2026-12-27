/**
 * 2.0: what the client accepted on their page is what holds. The server refuses a page behind
 * the quote on its day, hours or money (266), not on its place: a gig on hold follows the quote
 * as it is edited, so it could be confirmed in a place the client never saw.
 *
 * Only the client's own yes counts: one the admin recorded (by phone) is a yes to the quote as
 * it is now.
 */
import { supabase } from '@/lib/supabase';
import { acceptedStreet, type AcceptedAs } from '@/lib/acceptedAs';
import { isTbdVenue } from '@/lib/venueTbd';

const words = (v: unknown): string | null => String(v ?? '').replace(/\s+/g, ' ').trim() || null;
const venue = (v: unknown): string | null => (isTbdVenue(words(v)) ? null : words(v));
const same = (a: string | null, b: string | null) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

export interface AcceptedPlace {
  venue: string | null;
  city: string | null;
}
interface PlaceRow {
  venue_name?: string | null;
  venue?: string | null;
  venue_city?: string | null;
}
/** The quote's row, with what it said at their yes. */
interface QuoteRow extends PlaceRow {
  responded_at?: string | null;
  presentation?: unknown;
}
const placeOf = (r: PlaceRow): AcceptedPlace => ({ venue: venue(r.venue_name || r.venue), city: words(r.venue_city) });
export const samePlace = (a: AcceptedPlace, b: AcceptedPlace) => same(a.venue, b.venue) && same(a.city, b.city);

/** The place the client accepted on their page, when the quote says another one now. Null: nothing to put right. `street`: undefined, the quote's stays. */
export async function acceptedPlaceBehind(quoteId: string, quote: QuoteRow): Promise<(AcceptedPlace & { street?: string | null }) | null> {
  const { data: link, error } = await supabase.from('quote_links').select('status, accepted_snapshot').eq('quote_id', quoteId).maybeSingle();
  if (error) throw error;
  const row = link as { status?: string | null; accepted_snapshot?: { venue?: unknown; city?: unknown } | null } | null;
  const snap = row?.accepted_snapshot;
  if (row?.status !== 'accepted' || !snap || typeof snap !== 'object' || snap.venue === undefined) return null;
  const accepted: AcceptedPlace = { venue: venue(snap.venue), city: words(snap.city) };
  if (samePlace(accepted, placeOf(quote))) return null;
  const { data: yes, error: yesError } = await supabase
    .from('quote_activity').select('actor_id, created_at').eq('quote_id', quoteId).eq('kind', 'accepted').order('created_at', { ascending: false }).limit(1);
  if (yesError) throw yesError;
  return (Array.isArray(yes) && (yes[0] as { actor_id?: string | null } | undefined)?.actor_id)
    ? null
    : { ...accepted, street: acceptedStreet({ venue: quote.venue_name || quote.venue, trace: (quote.presentation as { acceptedAs?: AcceptedAs } | null | undefined)?.acceptedAs, respondedAt: quote.responded_at }, snap.venue) };
}

/**
 * Before the quote's gig is confirmed: a gig on hold that followed the quote to another place
 * goes back to the accepted one. A gig already confirmed, or put somewhere else by hand, is the
 * band's own. An error stops the confirm: the new place is never taken in silence.
 */
export async function giveGigAcceptedPlace(quoteId: string): Promise<void> {
  const { data, error } = await supabase.from('quotes').select('id, venue_name, venue_city, converted_to_event_id, responded_at, presentation').eq('id', quoteId).maybeSingle();
  if (error) throw error;
  const quote = data as (QuoteRow & { converted_to_event_id?: string | null }) | null;
  if (!quote) return;
  const accepted = await acceptedPlaceBehind(quoteId, quote);
  if (!accepted) return;
  const gigs = supabase.from('events').select('id, status, venue_name, venue, venue_city');
  const { data: found, error: gigError } = await (quote.converted_to_event_id
    ? gigs.eq('id', quote.converted_to_event_id)
    : gigs.eq('quote_id', quoteId)).order('created_at', { ascending: true }).limit(1);
  if (gigError) throw gigError;
  const gig = (Array.isArray(found) ? found[0] : null) as (PlaceRow & { id: string; status?: string | null }) | null;
  if (!gig || !HOLDS.includes(String(gig.status || '').toLowerCase()) || !samePlace(placeOf(gig), placeOf(quote))) return;
  const { error: upError } = await supabase
    .from('events')
    .update({ venue_name: accepted.venue, venue: accepted.venue, venue_city: accepted.city, ...(accepted.street === undefined ? {} : { venue_address: accepted.street }) })
    .eq('id', gig.id)
    .in('status', HOLDS);
  if (upError) throw upError;
}
const HOLDS = ['tentative', 'quoted', 'quote'];
