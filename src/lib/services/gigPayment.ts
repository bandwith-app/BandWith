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
import { paidGap, paidGigOf, restPaid, saidPaid, type PaidGig } from '@/lib/paidAmount';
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

/** 338 puts today's day on a later part whose amount changes: when some of it was only given back, its own day is written after. */
const writeLater = async (eventId: string, values: Record<string, unknown>, day: unknown): Promise<Done> => {
  const res = await write(eventId, values);
  if (res.error || !day || !values.paid_later_amount) return res;
  const again = () => write(eventId, { paid_later_on: day }).then((r) => !r.error, () => false);
  // The amounts are saved: a second try, and no "not saved" for a day.
  if (!(await again())) await again();
  return res;
};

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
  // Not read: the payment is marked all the same, and the answer about its deposit is asked again.
  const { row } = await readGig(eventId).catch(() => ({ row: null }));
  const res = await setStatus(eventId, 'paid');
  if (!res.error && row) await keepAnswer(eventId, row);
  return {
    ...res,
    undo: async () => {
      const back = await setGigPaid(eventId, false);
      return back.error || row?.kept_amount == null ? back : write(eventId, { kept_amount: row.kept_amount });
    },
  };
}

/**
 * The gig was just marked paid after an admin said how much the client had paid of a deposit over its price:
 * 338 starts the answer again when a gig is marked paid, so it is written again. Not written: asked once more.
 * What came in beyond that answer came now ($500, then $400), not with the deposit. Once it is the price
 * and all of the deposit there is nothing to answer: an answer left there would silence the question of a later price.
 */
export async function keepAnswer(eventId: string, before: Record<string, unknown>): Promise<void> {
  if (before.kept_amount == null || String(before.payment_status ?? '').toLowerCase() === 'paid') return;
  const said = Number(before.kept_amount) || 0;
  const fee = Number(before.fee) || 0;
  const has = Math.max(said, fee);
  // Not read: the answer is kept, or the deposit would be asked about again at once.
  const deposit = await clientMoneyOf(eventId, before).then((g) => g.deposit ?? 0, () => Infinity);
  const later = Math.round((has - said) * 100) / 100;
  await write(eventId, { paid_amount: has, kept_amount: has > fee || has < deposit ? has : null, ...(later > 0 ? { paid_later_amount: later } : {}) }).catch(() => undefined);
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

/** What an admin says the client paid, on a gig marked paid (or with a deposit received) whose price changed since. */
export async function setSaidPaid(eventId: string, amount: number): Promise<Marked> {
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  const res = await writeLater(eventId, saidPaid(await clientMoneyOf(eventId, row), amount), row.paid_later_on);
  return { ...res, undo: () => writeLater(eventId, asWas(row), row.paid_later_on) };
}

/** How much of the client's money the band kept after a cancelled gig; null: not answered again. */
export const setKept = (eventId: string, amount: number | null): Promise<Done> => write(eventId, { kept_amount: amount });

/** The gig's money for the rules of lib/paidAmount, with the deposit its quote recorded as received (Money's rule). */
export async function clientMoneyOf(eventId: string, row: Record<string, unknown>): Promise<PaidGig> {
  if (row.deposit_paid !== true) return paidGigOf(row);
  const { data } = await supabase.from('events').select('quote_id').eq('id', eventId).maybeSingle();
  const quoteId = (data as { quote_id?: string | null } | null)?.quote_id;
  return paidGigOf(row, quoteId ? await depositReceivedOn(quoteId) : null);
}

/** The deposit recorded as received on a quote; null: none there, or it couldn't be read (the gig's own counts). */
export async function depositReceivedOn(quoteId: string): Promise<number | null> {
  const { data } = await supabase.from('quote_links').select('deposit_received_amount').eq('quote_id', quoteId).maybeSingle();
  return Number((data as { deposit_received_amount?: number | string | null } | null)?.deposit_received_amount) || null;
}
