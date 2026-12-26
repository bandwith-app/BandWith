/**
 * The client's payment of a gig: "Mark as paid" where no accepted quote has a final balance to
 * close (most bar gigs: a fee and a handshake). Admins only: bw_save_event_fees (282) refuses
 * anyone else, writes the payment and nothing more, and the database stamps the day (212).
 *
 * And what the client paid when it isn't the price (338, lib/paidAmount): a price changed after the
 * payment, what came later, how much was kept of a cancelled gig. Those are the gig's own columns:
 * the events' policy lets only its admins write them, and 0 rows written is a refusal.
 */
import { supabase } from '@/lib/supabase';
import { paidGap, paidGigOf, restPaid, saidPaid } from '@/lib/paidAmount';
import { getEventPrivate } from './eventPrivate';
import { newFeeSave, sendFeeSave } from './eventFees';

/** Window event: a gig was marked paid or not paid, from any screen. The events are read again. */
export const GIG_PAID_CHANGED = 'bw:gig-paid-changed';

type Done = { error: unknown };
/** `undo` gives back what was there before this one change. */
type Marked = Done & { undo?: () => Promise<Done> };

const readGig = async (eventId: string): Promise<{ row: Record<string, unknown> | null; error: unknown }> => {
  const { data, error } = await getEventPrivate([eventId]);
  const row = data[0]?.private ?? null;
  return { row, error: error ?? (row ? null : new Error('This gig could not be read')) };
};

const write = async (eventId: string, values: Record<string, unknown>): Promise<Done> => {
  const { data, error } = await supabase.from('events').update(values).eq('id', eventId).select('id');
  return { error: error ?? (data?.length ? null : new Error('Not saved')) };
};

/** The four columns as they were read, to put them back. */
const asWas = (row: Record<string, unknown>) => ({
  paid_amount: row.paid_amount ?? null,
  paid_later_amount: row.paid_later_amount ?? null,
  paid_later_on: row.paid_later_on ?? null,
  kept_amount: row.kept_amount ?? null,
});

const setStatus = async (eventId: string, status: string): Promise<Done> => {
  const res = await sendFeeSave(eventId, newFeeSave({ members: [] }), { payment_status: status });
  if (res.kind === 'saved') return { error: null };
  return { error: ('error' in res ? res.error : null) ?? new Error('Not saved') };
};

export async function setGigPaid(eventId: string, paid: boolean): Promise<Marked> {
  if (!paid) {
    // Undo gives back what was there: a deposit already received is still received.
    const { row, error } = await readGig(eventId);
    if (error || !row) return { error };
    const res = await setStatus(eventId, row.deposit_paid === true ? 'partial' : 'pending');
    // Taken off by mistake: paid again on its own day, with what was on record (before 338: at its price, today).
    const back = () => (row.paid_amount === undefined ? setStatus(eventId, 'paid') : write(eventId, { payment_status: 'paid', paid_on: row.paid_on ?? null, ...asWas(row) }));
    return { ...res, undo: back };
  }
  const res = await setStatus(eventId, 'paid');
  return { ...res, undo: () => setGigPaid(eventId, false) };
}

/** A gig marked paid with something still to collect: the rest came in today, what came before keeps its day. */
export async function setRestPaid(eventId: string): Promise<Marked> {
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  // Someone else answered meanwhile: there is nothing left to record.
  if (!paidGap(paidGigOf(row))?.owed) return { error: null };
  const res = await write(eventId, restPaid(paidGigOf(row)));
  return { ...res, undo: () => write(eventId, asWas(row)) };
}

/** What an admin says the client paid, on a gig marked paid whose price changed since. */
export async function setSaidPaid(eventId: string, amount: number): Promise<Marked> {
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  const res = await write(eventId, saidPaid(paidGigOf(row), amount));
  return { ...res, undo: () => write(eventId, asWas(row)) };
}

/** How much of the client's money the band kept after a cancelled gig; null: not answered again. */
export const setKept = (eventId: string, amount: number | null): Promise<Done> => write(eventId, { kept_amount: amount });

/** The deposit recorded as received on a quote; null: none there, or it couldn't be read (the gig's own counts). */
export async function depositReceivedOn(quoteId: string): Promise<number | null> {
  const { data } = await supabase.from('quote_links').select('deposit_received_amount').eq('quote_id', quoteId).maybeSingle();
  return Number((data as { deposit_received_amount?: number | string | null } | null)?.deposit_received_amount) || null;
}
