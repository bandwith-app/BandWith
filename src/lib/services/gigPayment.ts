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
import { isAnsweredLate, isNoAnswer, isOfflineError, isServerUnreachable } from '@/lib/offline/networkErrors';
import { cameFirst, paidGap, paidGigOf, restPaid, saidPaid, type PaidGig } from '@/lib/paidAmount';
import { getEventPrivate } from './eventPrivate';
import { newFeeSave, sendFeeSave } from './eventFees';

/** Window event: a gig was marked paid or not paid, from any screen. The events are read again. */
export const GIG_PAID_CHANGED = 'bw:gig-paid-changed';

/** `maybe`: no answer came, it may have been saved. */
type Done = { error: unknown; maybe?: boolean };
/** `undo` gives back what was there before this one change. */
type Marked = Done & { undo?: () => Promise<Done> };

const readGig = async (eventId: string): Promise<{ row: Record<string, unknown> | null; error: unknown }> => {
  await settleOwed([eventId]);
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

/**
 * What an admin said of the client's money, to be written after a change that makes 338 forget it. It waits on this
 * device until it is saved: a lost signal, or an answer that never came back, must not turn "$500" into the whole
 * deposit. Written only while the gig is still as that change left it: an answer given meanwhile wins.
 */
interface Owed {
  eventId: string;
  values: Record<string, unknown>;
  /** The private columns that must still read so. */
  still: Record<string, unknown>;
  at: number;
}
const OWED = 'bw-money-owed';
const readOwed = (): Owed[] => {
  try {
    const all = JSON.parse(localStorage.getItem(OWED) ?? '[]') as Owed[];
    return Array.isArray(all) ? all.filter((o) => o?.eventId && Date.now() - o.at < 30 * 86_400_000) : [];
  } catch {
    return [];
  }
};
const saveOwed = (all: Owed[]) => {
  try {
    if (all.length) localStorage.setItem(OWED, JSON.stringify(all));
    else localStorage.removeItem(OWED);
  } catch {
    /* no room: only what is tried now */
  }
};
const forget = (eventId: string) => saveOwed(readOwed().filter((o) => o.eventId !== eventId));
const owe = (o: Omit<Owed, 'at'>) => saveOwed([...readOwed().filter((x) => x.eventId !== o.eventId), { ...o, at: Date.now() }]);
/** The gigs whose change is on its way now. */
const changing = new Set<string>();
const sameValue = (a: unknown, b: unknown) => (a == null || a === '' ? null : String(typeof b === 'number' ? Number(a) : a)) === (b == null ? null : String(b));

/** Written now, twice if the first try fails; not saved, it waits (settleOwed). */
const payOwed = async (o: Omit<Owed, 'at'>): Promise<void> => {
  for (let i = 0; i < 2; i++) {
    const { error } = await write(o.eventId, o.values).catch((e: unknown) => ({ error: e }));
    if (!error) return forget(o.eventId);
  }
};

/** What is still waiting, for these gigs or for all: when the app opens, when it is back online, and before a gig's money is read here. */
export async function settleOwed(eventIds?: readonly string[]): Promise<void> {
  const waiting = readOwed().filter((o) => !changing.has(o.eventId) && (!eventIds || eventIds.includes(o.eventId)));
  if (!waiting.length) return;
  const { data, error } = await getEventPrivate(waiting.map((o) => o.eventId));
  if (error) return;
  let wrote = false;
  for (const o of waiting) {
    const row = data.find((d) => d.event_id === o.eventId)?.private;
    // Not this account's gig: whoever it is may sign in again.
    if (!row) continue;
    if (Object.entries(o.still).some(([k, v]) => !sameValue(row[k], v))) forget(o.eventId);
    else {
      await payOwed(o);
      wrote = true;
    }
  }
  if (wrote && typeof window !== 'undefined') window.dispatchEvent(new Event(GIG_PAID_CHANGED));
}

const num = (v: unknown) => Number(v) || 0;
/** The change may have been made all the same: its answer never came. */
const mayHaveGone = (e: unknown) => isOfflineError(e) || isNoAnswer(e) || isAnsweredLate(e) || isServerUnreachable(e);
type Keep = 'paid' | 'notPaid' | 'calledOff';
const keptAfter = async (how: Keep, eventId: string, row: Record<string, unknown>): Promise<Omit<Owed, 'at'> | null> => {
  const paid = String(row.payment_status ?? '').toLowerCase() === 'paid';
  if (row.kept_amount == null && !num(row.paid_later_amount)) return null;
  // Only the deposit is left when a gig isn't marked paid.
  const still = { deposit_paid: true, deposit_amount: row.deposit_amount ?? null, kept_amount: null };
  if (how === 'paid') {
    if (paid || row.kept_amount == null) return null;
    const said = num(row.kept_amount);
    const fee = num(row.fee);
    const has = Math.max(said, fee);
    const deposit = (await clientMoneyOf(eventId, row)).deposit ?? 0;
    // What came in beyond that answer came now ($500, then $400), not with the deposit. Once it is the price and all of
    // the deposit there is nothing to answer: an answer left there would silence the question of a later price.
    const later = Math.round((has - said) * 100) / 100;
    return {
      eventId,
      values: { paid_amount: has, kept_amount: has > fee || has < deposit ? has : null, ...(later > 0 ? { paid_later_amount: later } : {}) },
      still: { payment_status: 'paid', paid_amount: fee || null, paid_later_amount: null, kept_amount: null },
    };
  }
  if (row.deposit_paid !== true) return null;
  const g = await clientMoneyOf(eventId, row);
  if (how === 'calledOff') {
    // Paid: what was paid stays on record. All of the deposit: how much of it was kept is still to be said.
    if (paid || num(row.kept_amount) >= (g.deposit ?? 0)) return null;
    return { eventId, values: { kept_amount: num(row.kept_amount) }, still: { ...still, paid_amount: null } };
  }
  const first = paid ? cameFirst(g) : null;
  return first == null ? null : { eventId, values: { kept_amount: first }, still: { ...still, paid_amount: null } };
};

/**
 * The one door for a change that makes 338 start an admin's answer again: marked paid, not paid any more, called off,
 * from any screen. Reads the gig as it is now, makes the change, and writes the answer again. Not read: not changed.
 */
export async function keepSaid<T extends { error: unknown; maybe?: boolean }>(eventIds: readonly string[], how: Keep, change: () => Promise<T>): Promise<T | Done> {
  await settleOwed(eventIds);
  const { data, error } = await getEventPrivate([...eventIds]);
  if (error) return { error };
  const kept = (await Promise.all(data.map((d) => keptAfter(how, d.event_id, d.private)))).filter((o) => o !== null);
  for (const o of kept) {
    changing.add(o.eventId);
    // Before the change: its own answer may never come back.
    owe(o);
  }
  try {
    const res = await change();
    if (!res.error) for (const o of kept) await payOwed(o);
    else if (!res.maybe && !mayHaveGone(res.error)) kept.forEach((o) => forget(o.eventId));
    return res;
  } catch (e) {
    if (!mayHaveGone(e)) kept.forEach((o) => forget(o.eventId));
    throw e;
  } finally {
    kept.forEach((o) => changing.delete(o.eventId));
  }
}

/** 338 puts today's day on a later part whose amount changes: when some of it was only given back, its own day is written after. */
const writeLater = async (eventId: string, values: Record<string, unknown>, day: unknown): Promise<Done> => {
  const res = await write(eventId, values);
  if (res.error || !day || !values.paid_later_amount) return res;
  const o = { eventId, values: { paid_later_on: day }, still: { payment_status: 'paid', paid_later_amount: values.paid_later_amount } };
  owe(o);
  await payOwed(o);
  return res;
};

const setStatus = async (eventId: string, status: string): Promise<Done> => {
  const res = await sendFeeSave(eventId, newFeeSave({ members: [] }), { payment_status: status });
  if (res.kind === 'saved') return { error: null };
  return { error: ('error' in res ? res.error : null) ?? new Error('Not saved'), maybe: res.kind === 'noAnswer' };
};

export async function setGigPaid(eventId: string, paid: boolean): Promise<Marked> {
  if (paid) return { ...(await keepSaid([eventId], 'paid', () => setStatus(eventId, 'paid'))), undo: () => setGigPaid(eventId, false) };
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  // Undo gives back what was there: a deposit already received is still received.
  const res = await keepSaid([eventId], 'notPaid', () => setStatus(eventId, row.deposit_paid === true ? 'partial' : 'pending'));
  return {
    ...res,
    // Taken off by mistake: paid again on its own day, with what was on record (before 338: at its price, today).
    undo: async () => {
      if (row.paid_amount === undefined) return setStatus(eventId, 'paid');
      const back = await write(eventId, { payment_status: 'paid', paid_on: row.paid_on ?? null, ...asWas(row) });
      if (back.error || row.kept_amount == null) return back;
      // The same answer sent along with "paid" is one 338 starts again: written after it.
      const o = { eventId, values: { kept_amount: row.kept_amount }, still: { payment_status: 'paid', paid_amount: row.paid_amount ?? null, kept_amount: null } };
      owe(o);
      await payOwed(o);
      return back;
    },
  };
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
