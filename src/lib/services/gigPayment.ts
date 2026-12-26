/**
 * The client's payment of a gig: "Mark as paid" where no accepted quote has a final balance to
 * close (most bar gigs: a fee and a handshake). Admins only: bw_save_event_fees (282) refuses
 * anyone else, writes the payment and nothing more, and the database stamps the day (212).
 */
import { getEventPrivate } from './eventPrivate';
import { newFeeSave, sendFeeSave } from './eventFees';

/** Window event: a gig was marked paid or not paid, from any screen. The events are read again. */
export const GIG_PAID_CHANGED = 'bw:gig-paid-changed';

export async function setGigPaid(eventId: string, paid: boolean): Promise<{ error: unknown }> {
  let status = 'paid';
  if (!paid) {
    // Undo gives back what was there: a deposit already received is still received.
    const { data, error } = await getEventPrivate([eventId]);
    const row = data[0]?.private;
    if (error || !row) return { error: error ?? new Error('This gig could not be read') };
    status = row.deposit_paid === true ? 'partial' : 'pending';
  }
  const res = await sendFeeSave(eventId, newFeeSave({ members: [] }), { payment_status: status });
  if (res.kind === 'saved') return { error: null };
  return { error: ('error' in res ? res.error : null) ?? new Error('Not saved') };
}
