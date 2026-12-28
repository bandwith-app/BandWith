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
import { deviceAccount } from '@/lib/deviceAccount';
import { whileSending } from '@/lib/sendingNow';
import { isCancelledStatus } from '@/lib/eventStatus';
import { cameFirst, cameInOf, depositCameIn, paidGap, paidGigOf, paymentIn, restPaid, saidPaid, withCameIn, withSaidAt, type CameIn, type PaidGig } from '@/lib/paidAmount';
import { previousOtherReceived } from '@/lib/otherReceived';
import type { ClientBalance } from '@/quote/types';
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
  return { row: row && (await withOwed(eventId, row)), error: error ?? (row ? null : new Error('This gig could not be read')) };
};

/** `at`: written only while the gig is still as it was read then (updated_at: a private column can't be a filter, 081). */
const write = async (eventId: string, values: Record<string, unknown>, at?: string | null): Promise<Done> => {
  const mine = supabase.from('events').update(values).eq('id', eventId);
  const { data, error } = await (at ? mine.eq('updated_at', at) : mine).select('id');
  return { error: error ?? (data?.length ? null : new Error('Not saved')) };
};

/** What an admin says now takes the place of what still waited. */
const writeNow = async (eventId: string, values: Record<string, unknown>): Promise<Done> => {
  const res = await write(eventId, values);
  if (!res.error) forget(eventId);
  return res;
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
 * device until its figure is saved or a newer answer is there: a lost signal, or an answer that never came back, must
 * not turn "$500" into the whole deposit. It counts among the changes waiting.
 */
interface Owed {
  eventId: string;
  owner?: string | null;
  values: Record<string, unknown>;
  /** The line of what had come in of the deposit (cameInOf), put in the notes as they are then; null: taken off. */
  cameIn?: CameIn | null;
  /** The private columns that must still read so. */
  still: Record<string, unknown>;
  /** The gig's money with it: marked paid or not, and the four columns. */
  paid: boolean;
  as: Record<string, unknown>;
  at: number;
}
type ToOwe = Omit<Owed, 'at' | 'owner'>;
const OWED = 'bw-money-owed';
/** Window event: what waits here changed. */
export const MONEY_OWED = 'bw:money-owed';
const readOwed = (): Owed[] => {
  try {
    const all = JSON.parse(localStorage.getItem(OWED) ?? '[]') as Owed[];
    return Array.isArray(all) ? all.filter((o) => o?.eventId && o.as) : [];
  } catch {
    return [];
  }
};
const told = () => typeof window !== 'undefined' && window.dispatchEvent(new Event(MONEY_OWED));
const saveOwed = (all: Owed[]) => {
  try {
    if (all.length) localStorage.setItem(OWED, JSON.stringify(all));
    else localStorage.removeItem(OWED);
  } catch {
    /* no room: only what is tried now */
  }
  told();
};
const forget = (eventId: string) => {
  const all = readOwed();
  if (all.some((o) => o.eventId === eventId)) saveOwed(all.filter((o) => o.eventId !== eventId));
};
const owe = (o: ToOwe) => saveOwed([...readOwed().filter((x) => x.eventId !== o.eventId), { ...o, owner: deviceAccount(), at: Date.now() }]);
/** Another account's stays for its next sign-in. */
const mineOwed = (): Owed[] => readOwed().filter((o) => !o.owner || deviceAccount() === undefined || o.owner === deviceAccount());
/** The gigs whose change is on its way now. */
const changing = new Set<string>();
/** How many of this account's wait here for a signal. */
export const owedCount = (): number => mineOwed().filter((o) => !changing.has(o.eventId)).length;

const num = (v: unknown) => Number(v) || 0;
const isPaidRow = (row: Record<string, unknown>) => String(row.payment_status ?? '').toLowerCase() === 'paid';
const sameValue = (a: unknown, b: unknown) => (a == null || a === '' ? null : String(typeof b === 'number' ? Number(a) : a)) === (b == null ? null : String(b));

/** The same answer for the gig as it is now: marked paid, not paid or called off meanwhile, here or by somebody else. Null: a newer one is there. */
const stillOwed = async (o: ToOwe, row: Record<string, unknown>): Promise<ToOwe | null> => {
  if (Object.entries(o.still).every(([k, v]) => sameValue(row[k], v))) {
    // Called off by somebody else since: what had come in is said too.
    if (o.paid || o.cameIn !== undefined || o.values.kept_amount == null || !(await clientMoneyOf(o.eventId, row)).cancelled) return o;
    return { ...o, cameIn: { amount: num(o.values.kept_amount), open: true } };
  }
  const paid = isPaidRow(row);
  const deposit = 'deposit_amount' in o.as && (row.deposit_paid !== true || !sameValue(row.deposit_amount, o.as.deposit_amount as number | null));
  if (paid === o.paid || deposit || row.kept_amount != null || num(row.paid_later_amount) || (paid && !sameValue(row.paid_amount, num(row.fee) || null))) return null;
  return keptAfter(paid ? 'paid' : 'notPaid', o.eventId, { ...row, ...o.as, payment_status: o.paid ? 'paid' : 'partial' });
};

/** The gig with what waits here for it: the next change starts from the true figures, saved or not. */
const withOwed = async (eventId: string, row: Record<string, unknown>): Promise<Record<string, unknown>> => {
  const o = mineOwed().find((x) => x.eventId === eventId);
  const now = o && (await stillOwed(o, row));
  return now ? { ...row, ...now.as, ...(now.cameIn !== undefined ? { internal_notes: withCameIn(row.internal_notes, now.cameIn) } : {}) } : row;
};

/** Written now, tried twice; not saved, it waits (settleOwed). True: written. Nothing said by somebody else meanwhile is written over. */
const payOwed = async (o: ToOwe): Promise<boolean> => {
  for (let i = 0; i < 2; i++) {
    try {
      const { data: seen, error } = await supabase.from('events').select('updated_at').eq('id', o.eventId).maybeSingle();
      if (error) continue;
      const read = await getEventPrivate([o.eventId]);
      if (read.error) continue;
      const row = read.data[0]?.private;
      const now = row ? await stillOwed(o, row) : null;
      // No such gig any more, or not theirs to say; or a newer answer.
      if (!row || !now) {
        forget(o.eventId);
        return false;
      }
      const values = {
        ...now.values,
        // It came on the day the gig was marked paid, not on the day this is saved.
        ...(num(now.values.paid_later_amount) && !now.values.paid_later_on && row.paid_on ? { paid_later_on: row.paid_on } : {}),
        ...(now.cameIn !== undefined ? { internal_notes: withCameIn(row.internal_notes, now.cameIn) } : {}),
      };
      if (!(await write(o.eventId, values, (seen as { updated_at?: string | null } | null)?.updated_at)).error) {
        forget(o.eventId);
        return true;
      }
    } catch {
      /* tried again, or later */
    }
  }
  return false;
};

/** What is still waiting, for these gigs or for all: when the app opens or comes back, online again, and before a gig's money is read here. */
export async function settleOwed(eventIds?: readonly string[]): Promise<void> {
  const waiting = mineOwed().filter((x) => !changing.has(x.eventId) && (!eventIds || eventIds.includes(x.eventId)));
  if (!waiting.length) return;
  let wrote = false;
  await whileSending((async () => {
    for (const o of waiting) wrote = (await payOwed(o)) || wrote;
  })());
  if (wrote && typeof window !== 'undefined') window.dispatchEvent(new Event(GIG_PAID_CHANGED));
}

/** The change may have been made all the same: its answer never came. */
const mayHaveGone = (e: unknown) => isOfflineError(e) || isNoAnswer(e) || isAnsweredLate(e) || isServerUnreachable(e);
type Keep = 'paid' | 'notPaid' | 'calledOff';
const keptAfter = async (how: Keep, eventId: string, row: Record<string, unknown>, came?: number | null): Promise<ToOwe | null> => {
  const paid = isPaidRow(row);
  if (row.kept_amount == null && !num(row.paid_later_amount) && !cameInOf(row.internal_notes) && came == null) return null;
  const g = await clientMoneyOf(eventId, row);
  const deposit = g.deposit ?? 0;
  const of = { deposit_paid: row.deposit_paid ?? null, deposit_amount: row.deposit_amount ?? null };
  const none = { paid_amount: null, paid_later_amount: null, paid_later_on: null, kept_amount: null };
  if (how === 'paid') {
    if (paid || (row.kept_amount == null && came == null)) return null;
    const fee = num(row.fee);
    const said = row.kept_amount == null ? null : num(row.kept_amount);
    const has = Math.max(said ?? 0, came ?? fee);
    // What came in beyond that answer came now ($500, then $400), not with the deposit. Once it is the price and all of
    // the deposit there is nothing to answer: an answer left there would silence the question of a later price.
    const later = said === null ? 0 : Math.round((has - said) * 100) / 100;
    if (said === null && has === fee) return null;
    const kept = said !== null && ((has === said && has > fee) || has < deposit) ? has : null;
    const values = { paid_amount: has, kept_amount: kept, ...(later > 0 ? { paid_later_amount: later } : {}) };
    return { eventId, values, still: { payment_status: 'paid', paid_amount: fee || null, paid_later_amount: null, kept_amount: null }, paid: true, as: { ...of, ...none, ...values } };
  }
  if (row.deposit_paid !== true) return null;
  // Only the deposit is left when a gig isn't marked paid.
  const still = { deposit_paid: true, deposit_amount: row.deposit_amount ?? null, paid_amount: null, kept_amount: null };
  const line = (n: number | null, open: boolean): CameIn | null => (n != null && n < deposit ? { amount: n, open } : null);
  if (how === 'calledOff') {
    // What was paid stays on record; which of it was the deposit is said in the notes.
    if (paid) {
      const cameIn = line(cameFirst(g), true);
      return !cameIn && !g.cameIn ? null : { eventId, values: {}, cameIn, still: { payment_status: 'paid' }, paid: true, as: { ...of, ...asWas(row), kept_amount: null } };
    }
    // How much of it was kept is still to be said: until then what came in counts. All of the deposit: nothing to
    // write, but the line of an earlier time goes.
    const cameIn = line(g.keptAmount ?? null, true);
    if (!cameIn) return g.cameIn ? { eventId, values: {}, cameIn, still, paid: false, as: { ...of, ...none } } : null;
    return { eventId, values: { kept_amount: cameIn.amount }, cameIn, still, paid: false, as: { ...of, ...none, kept_amount: cameIn.amount } };
  }
  const first = paid ? cameFirst(g) : null;
  if (first == null) return null;
  const cameIn = g.cancelled ? line(Math.min(depositCameIn(g), g.cameIn?.amount ?? Infinity), g.keptAmount == null) : undefined;
  return { eventId, values: { kept_amount: first }, ...(cameIn !== undefined ? { cameIn } : {}), still, paid: false, as: { ...of, ...none, kept_amount: first } };
};

/**
 * The one door for a change that makes 338 start an admin's answer again: marked paid, not paid any more, called off,
 * from any screen. Reads the gig as it is now, makes the change, and writes the answer again. Not read: not changed.
 * `came`: all that has come in, when a balance is marked as received and it wasn't worked out from the gig's price.
 */
export async function keepSaid<T extends { error: unknown; maybe?: boolean }>(eventIds: readonly string[], how: Keep, change: () => Promise<T>, came?: number | null): Promise<T | Done> {
  await settleOwed(eventIds);
  const { data, error } = await getEventPrivate([...eventIds]);
  if (error) return { error };
  const before = mineOwed().filter((o) => eventIds.includes(o.eventId));
  const kept = (await Promise.all(data.map(async (d) => keptAfter(how, d.event_id, await withOwed(d.event_id, d.private), came)))).filter((o) => o !== null);
  for (const o of kept) {
    changing.add(o.eventId);
    // Before the change: its own answer may never come back.
    owe(o);
  }
  /** Not changed: what waited before still does. */
  const asBefore = () => kept.forEach((o) => {
    const old = before.find((x) => x.eventId === o.eventId);
    if (old) owe(old);
    else forget(o.eventId);
  });
  try {
    const res = await change();
    if (!res.error) for (const o of kept) await payOwed(o);
    else if (!res.maybe && !mayHaveGone(res.error)) asBefore();
    return res;
  } catch (e) {
    if (!mayHaveGone(e)) asBefore();
    throw e;
  } finally {
    kept.forEach((o) => changing.delete(o.eventId));
    if (kept.length) told();
  }
}

/** 338 puts today's day on a later part whose amount changes: when some of it was only given back, its own day is written after. */
const writeLater = async (eventId: string, values: Record<string, unknown>, day: unknown): Promise<Done> => {
  const res = await writeNow(eventId, values);
  if (res.error || !day || !values.paid_later_amount) return res;
  const o = { eventId, values: { paid_later_on: day }, still: { payment_status: 'paid', paid_later_amount: values.paid_later_amount }, paid: true, as: { ...asWas(values), paid_later_on: day } };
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
      const back = await writeNow(eventId, { payment_status: 'paid', paid_on: row.paid_on ?? null, ...asWas(row) });
      if (back.error || row.kept_amount == null) return back;
      // The same answer sent along with "paid" is one 338 starts again: written after it.
      const o = { eventId, values: { kept_amount: row.kept_amount }, still: { payment_status: 'paid', paid_amount: row.paid_amount ?? null, kept_amount: null }, paid: true, as: asWas(row) };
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
  const res = await writeNow(eventId, restPaid(paidGigOf(row)));
  return { ...res, undo: () => writeNow(eventId, asWas(row)) };
}

/** The columns a payment changes, as they were. */
const moneyAsWas = (row: Record<string, unknown>) => ({
  payment_status: row.payment_status ?? 'pending', deposit_amount: row.deposit_amount ?? null, deposit_paid: row.deposit_paid === true, paid_on: row.paid_on ?? null, ...asWas(row),
});

/** A part of the money on a gig with no quote: a deposit, one more part, or the last one. */
export async function recordPayment(eventId: string, amount: number): Promise<Marked> {
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  const res = await writeNow(eventId, paymentIn(await clientMoneyOf(eventId, row), amount));
  return { ...res, undo: () => writeNow(eventId, moneyAsWas(row)) };
}

/** What had come in on it never came, or went back: nothing is received any more. */
export async function takeBackPayments(eventId: string): Promise<Marked> {
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  const res = await writeNow(eventId, { deposit_paid: false, deposit_amount: null, payment_status: 'pending' });
  return { ...res, undo: () => writeNow(eventId, moneyAsWas(row)) };
}

/** What an admin says the client paid, on a gig marked paid (or with a deposit received) whose price changed since. */
export async function setSaidPaid(eventId: string, amount: number): Promise<Marked> {
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  const said = saidPaid(await clientMoneyOf(eventId, row), amount);
  // The price it was said at goes with it: no other device asks again for the same one.
  const res = await writeLater(eventId, { ...said, internal_notes: withSaidAt(row.internal_notes, num(row.fee)) }, row.paid_later_on);
  return { ...res, undo: () => writeLater(eventId, { ...asWas(row), internal_notes: row.internal_notes ?? null }, row.paid_later_on) };
}

/** "Yes, still to collect": nothing of the money changes, only that it was asked at this price. Not saved: asked again elsewhere. */
export async function noteStillToCollect(eventId: string, price: number): Promise<void> {
  const { data } = await getEventPrivate([eventId]);
  const row = data[0]?.private;
  if (!row || (await write(eventId, { internal_notes: withSaidAt(row.internal_notes, price) })).error) return;
  // The screens that have this gig open read the notes again: a save of theirs starts from these.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(GIG_PAID_CHANGED));
}

/** How much of the client's money the band kept after a cancelled gig; null: not answered again. */
export async function setKept(eventId: string, amount: number | null): Promise<Done> {
  const { row, error } = await readGig(eventId);
  if (error || !row) return { error };
  const came = isPaidRow(row) ? null : cameInOf(row.internal_notes);
  // Nothing was said when it was called off: a line of what had come in is of an older time.
  const line = came && { internal_notes: withCameIn(row.internal_notes, row.kept_amount == null ? null : { ...came, open: amount == null }) };
  return writeNow(eventId, { kept_amount: amount, ...line });
}

/** The gig's money for the rules of lib/paidAmount, with the deposit its quote recorded as received (Money's rule). */
export async function clientMoneyOf(eventId: string, row: Record<string, unknown>): Promise<PaidGig> {
  if (row.deposit_paid !== true) return paidGigOf(row);
  const { data } = await supabase.from('events').select('quote_id, status').eq('id', eventId).maybeSingle();
  const { quote_id: quoteId, status } = (data ?? {}) as { quote_id?: string | null; status?: string | null };
  return { ...paidGigOf(row, quoteId ? (await receivedOnQuote(quoteId)).deposit : null), cancelled: isCancelledStatus(status) };
}

/** What a quote recorded as received: the deposit (null: none there, or it couldn't be read: the gig's own counts), and what was paid besides it. */
export async function receivedOnQuote(quoteId: string): Promise<{ deposit: number | null; other: number }> {
  const { data } = await supabase.from('quote_links').select('deposit_received_amount, balance_sent').eq('quote_id', quoteId).maybeSingle();
  const row = data as { deposit_received_amount?: number | string | null; balance_sent?: ClientBalance | null } | null;
  return { deposit: Number(row?.deposit_received_amount) || null, other: previousOtherReceived(row?.balance_sent) };
}
