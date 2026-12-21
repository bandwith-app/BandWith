/**
 * 12-20 #160: a new quote is saved in steps: the date on hold (a tentative
 * event), its lineup, then the quote. "Quote saved" says only what was
 * saved: a date that is not held, or a lineup not added to it, is named, with
 * Try again (which redoes only that step).
 */
import { supabase } from '@/lib/supabase';
import { createEvent } from '@/lib/services/events';
import { saveEventLineup, type LineupRow } from '@/lib/services/eventMemberMoney';
import {
  clearQuoteHoldFailed,
  forgetHoldEvent,
  forgetLooseHold,
  holdEventId,
  keepLooseHold,
  keptHoldEventId,
  looseHold,
} from '@/lib/quoteHoldFailed';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { newLocalId } from '@/lib/sessionUser';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** What did not go through: the date on hold, or only its lineup. */
export type QuoteHoldMiss = 'date' | 'lineup' | null;

export function savedQuoteMessage(number: string, miss: QuoteHoldMiss, t: T): { message: string; type: 'success' | 'error' } {
  if (miss === 'date') return { message: t('Quote {number} saved. Date: not held yet.', { number }), type: 'error' };
  if (miss === 'lineup') return { message: t('Quote {number} saved. Lineup: not added to the date yet.', { number }), type: 'error' };
  return { message: t('Quote {number} saved', { number }), type: 'success' };
}

type Made = { id: string | null; error: unknown };

/**
 * Makes a gig on hold under the id its earlier tries used (`idOf`): one that reached the server with
 * its reply lost is found, and brought to what is wanted now. No longer on hold (someone confirmed or
 * canceled it from the calendar), it is theirs: the date gets another one (`another`: a new id, kept).
 * `lineup`: who the gig is for; anyone else an earlier try put on it is taken off.
 */
async function makeOrFind(
  idOf: () => string,
  another: () => string,
  event: Record<string, unknown>,
  lineup?: readonly { user_id: string }[],
): Promise<Made> {
  const make = (id: string) => createEvent({ ...event, id } as Parameters<typeof createEvent>[0]);
  const refused = (error: unknown): Made => ({ id: null, error: error || new Error('Event not created') });
  const id = idOf();
  const { data, error } = await make(id);
  if (data?.id) return { id: data.id, error: null };
  if ((error as { code?: string } | null)?.code !== '23505') return refused(error);
  const { id: _id, band_id: _band, ...wanted } = event;
  const { data: found, error: upErr } = await supabase.from('events').update(wanted).eq('id', id).eq('status', 'tentative').select('id');
  if (upErr) return refused(upErr);
  if (!Array.isArray(found) || found.length === 0) {
    const next = await make(another());
    return next.data?.id ? { id: next.data.id, error: null } : refused(next.error);
  }
  if (lineup) {
    const { data: rows, error: readErr } = await supabase.from('event_members').select('user_id').eq('event_id', id);
    if (readErr) return refused(readErr);
    const keep = new Set(lineup.map((r) => r.user_id));
    const gone = ((rows || []) as { user_id: string }[]).map((r) => r.user_id).filter((u) => !keep.has(u));
    if (gone.length > 0) {
      const { error: delErr } = await supabase.from('event_members').delete().eq('event_id', id).in('user_id', gone);
      if (delErr) return refused(delErr);
    }
  }
  return { id, error: null };
}

/** The tentative gig that holds a saved quote's date. Its id is the quote's own (holdEventId). */
export const makeHoldEvent = (quoteId: string, event: Record<string, unknown>, lineup?: readonly { user_id: string }[]): Promise<Made> =>
  makeOrFind(
    () => holdEventId(quoteId),
    () => {
      forgetHoldEvent(quoteId);
      return holdEventId(quoteId);
    },
    event,
    lineup,
  );

/** Takes back a gig on hold; one confirmed meanwhile stays. */
const takeBackEvent = async (id: string): Promise<unknown> => {
  try {
    const { error } = await supabase.from('events').delete().eq('id', id).eq('status', 'tentative');
    return error;
  } catch (error) {
    return error;
  }
};

/**
 * The quote's date is settled (`linked`: the gig holding it; not given: read from the quote): a gig that an earlier try left
 * behind with no reply goes. Not reached: its id stays, for the next time.
 */
export async function dropHoldEvent(quoteId: string, linked?: string | null): Promise<unknown> {
  const kept = keptHoldEventId(quoteId);
  if (!kept) return null;
  let holding = linked;
  if (holding === undefined) {
    const { data, error: readErr } = await supabase.from('quotes').select('converted_to_event_id').eq('id', quoteId).maybeSingle();
    if (readErr) return readErr;
    holding = (data as { converted_to_event_id?: string | null } | null)?.converted_to_event_id;
  }
  const error = kept === holding ? null : await takeBackEvent(kept);
  if (!error) forgetHoldEvent(quoteId);
  return error;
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
  const { data: now, error: readErr } = await supabase.from('quotes').select('converted_to_event_id').eq('id', quoteId).maybeSingle();
  // Not known: the link may be in. The gig stays, and the next try finds it by its id.
  if (readErr) return { eventId: null, error: error || readErr };
  const holding = (now as { converted_to_event_id?: string | null } | null)?.converted_to_event_id ?? null;
  if (holding === eventId) return { eventId, error: null };
  await takeBackEvent(eventId);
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
  const { id } = await makeHoldEvent(quoteId, hold.event, hold.lineup);
  if (!id) return { miss: 'date', eventId: null };
  const { eventId } = await linkHoldEvent(quoteId, id);
  if (!eventId) return { miss: 'date', eventId: null };
  // Held: the next save has nothing left to hold (a gig the user removes later never comes back).
  clearQuoteHoldFailed(quoteId);
  await dropHoldEvent(quoteId, eventId);
  // Held meanwhile by the quote's own save, with its lineup.
  if (eventId !== id) return { miss: null, eventId };
  if (hold.lineup.length > 0) {
    const { error: lineupErr } = await saveEventLineup(eventId, hold.lineup);
    if (lineupErr) return { miss: 'lineup', eventId };
  }
  return { miss: null, eventId };
}

/** Accounts and bands (`scope`) with a new quote being saved, or its gig still on its way: nothing is taken back then. */
const saving = new Set<string>();
const making = new Map<string, Promise<unknown>>();
const takingBack = new Map<string, Promise<boolean>>();

export const newQuoteScope = (userId: string | null | undefined, bandId: string): string => `${userId || 'me'}:${bandId}`;

/** The gig on hold of a new quote that was never saved: taken back (true: gone). Not reached: next time. */
export function takeBackLooseHold(scope: string): Promise<boolean> {
  const running = takingBack.get(scope);
  if (running) return running;
  const run = (async () => {
    const loose = looseHold(scope);
    if (!loose || saving.has(scope) || making.has(scope)) return false;
    if (loose.quoteTried) {
      // The quote may have been saved with its reply lost: its gig stays.
      const { data, error } = await supabase.from('quotes').select('id').eq('converted_to_event_id', loose.id).limit(1);
      if (error) return false;
      if (Array.isArray(data) && data.length > 0) {
        forgetLooseHold(scope, loose.id);
        return false;
      }
    }
    if (await takeBackEvent(loose.id)) return false;
    forgetLooseHold(scope, loose.id);
    return true;
  })()
    .catch(() => false)
    .finally(() => takingBack.delete(scope));
  takingBack.set(scope, run);
  return run;
}

export type NewQuoteHold =
  /** `miss`: what did not go through; the quote is saved all the same and says it. */
  | { offline?: false; eventId: string | null; miss: QuoteHoldMiss; triedId: string }
  /** No answer: a quote needs a connection, so nothing is saved. */
  | { offline: true };

/**
 * The date of a new quote on hold, before the quote is saved. Saved again after a lost reply, it is
 * the same gig. Always followed by settleNewQuoteHold.
 */
export async function holdNewQuoteDate(scope: string, event: Record<string, unknown>, lineup: LineupRow[], waitMs = 4500): Promise<NewQuoteHold> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('offline_timeout')), waitMs);
  });
  tooLong.catch(() => {});
  try {
    await Promise.race([takingBack.get(scope), tooLong]);
    // Left by a quote whose own save was sent: that quote may have it, so this one gets its own.
    if (looseHold(scope)?.quoteTried) await Promise.race([takeBackLooseHold(scope), tooLong]);
    if (looseHold(scope)?.quoteTried) throw new Error('offline');
  } catch {
    clearTimeout(timer);
    return { offline: true };
  }
  saving.add(scope);
  const another = () => {
    const id = newLocalId();
    keepLooseHold(scope, { id });
    return id;
  };
  let triedId = '';
  const run = makeOrFind(
    () => (triedId = looseHold(scope)?.id ?? another()),
    () => (triedId = another()),
    event,
    lineup,
  );
  making.set(scope, run);
  const settled = run.catch(() => null).then(() => {
    if (making.get(scope) === run) making.delete(scope);
  });
  try {
    const { id, error } = await Promise.race([run, tooLong]);
    if (!id) {
      if (isOfflineError(error)) return { offline: true };
      console.warn('[quotes] the date was not held:', error);
      return { eventId: null, miss: 'date', triedId };
    }
    if (lineup.length === 0) return { eventId: id, miss: null, triedId };
    const { error: lineupErr } = await saveEventLineup(id, lineup);
    if (lineupErr) console.warn('[quotes] the lineup was not added to the date:', lineupErr);
    return { eventId: id, miss: lineupErr ? 'lineup' : null, triedId };
  } catch (err) {
    if (!isOfflineError(err)) return { eventId: null, miss: 'date', triedId };
    // Still on its way: if it lands and nobody tried again meanwhile, it is taken back.
    void settled.then(() => takeBackLooseHold(scope));
    return { offline: true };
  } finally {
    clearTimeout(timer);
  }
}

/** The quote is about to be sent: from here a quote may point at its gig, whatever the reply. */
export const newQuoteSent = (scope: string): void => {
  const loose = looseHold(scope);
  if (loose) keepLooseHold(scope, { ...loose, quoteTried: true });
};

/** The new quote's save is over. `saved`: with this gig on hold (null: none), or not saved at all (undefined). */
export async function settleNewQuoteHold(scope: string, saved?: { triedId: string | null }): Promise<void> {
  saving.delete(scope);
  if (saved?.triedId) forgetLooseHold(scope, saved.triedId);
  if (looseHold(scope)) await takeBackLooseHold(scope);
}
