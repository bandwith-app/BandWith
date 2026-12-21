/**
 * Date on hold (178): the rules shared by the app and the demo database,
 * with no imports so the demo client can use them.
 */

/** The notification types of a hold (178). */
export const DATE_HOLD_TYPES = ['date_hold', 'date_hold_changed', 'date_hold_released'] as const;
export const isDateHoldType = (type: string | null | undefined): boolean =>
  !!type && (DATE_HOLD_TYPES as readonly string[]).includes(type);
/**
 * Notices after which the hold list may be stale: a hold, or its gig
 * confirmed, cancelled or moved; a quote accepted or declined (246: Home's
 * "Date confirmed" / "create the gig" cards load with the holds).
 */
const EVENT_CHANGE_TYPES = ['event_confirmed', 'event_cancelled', 'event_update', 'event_invite', 'quote_accepted', 'quote_declined'];
export const refreshesDateHolds = (type: string | null | undefined): boolean =>
  isDateHoldType(type) || (!!type && EVENT_CHANGE_TYPES.includes(type));

/**
 * Still a quote, so members don't see it (bw_event_is_quote, 111): not a
 * rehearsal, not confirmed or completed, and quote-linked or tentative.
 */
export function isQuoteStageEvent(ev: { status?: string | null; eventType?: string | null; event_type?: string | null; quoteId?: string | null; quote_id?: string | null; cancelled?: boolean }): boolean {
  const status = String(ev.status || '').toLowerCase();
  const type = String(ev.eventType || ev.event_type || '').toLowerCase();
  // A cancelled gig made from a quote is the gig, not a quote (review B1; as the server's bw_event_quote_private).
  // `cancelled`: the app's own item, listed as DRAFT once cancelled.
  if (ev.cancelled || type === 'rehearsal' || status === 'confirmed' || status === 'completed' || status === 'cancelled' || status === 'canceled') return false;
  return !!(ev.quoteId || ev.quote_id) || type === 'quote' || ['tentative', 'quoted', 'quote'].includes(status);
}
