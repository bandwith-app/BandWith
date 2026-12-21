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
  clearLineupOwed,
  clearQuoteHoldFailed,
  forgetHoldEvent,
  forgetLooseHold,
  holdEventId,
  keepLooseHold,
  keptHoldEventId,
  looseHold,
  markLineupOwed,
  noteOwnUpdate,
  ownUpdateOf,
  quotesWithKeptEvent,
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

/** `made`: a new row, not one found again. */
type Made = { id: string | null; error: unknown; made?: boolean };

/**
 * Makes a gig on hold under the id its earlier tries used (`idOf`): one that reached the server with
 * its reply lost is found, and brought to what is wanted now. No longer on hold (someone confirmed or
 * canceled it from the calendar), it is theirs: the date gets another one (`another`: a new id, kept).
 * `lineup`: who the gig is for; anyone else an earlier try put on it is taken off.
 * `current`: false once a later try took over (this one was too slow): it writes nothing more, or
 * the date and the fee of the first try would go back over the second's.
 */
async function makeOrFind(
  idOf: () => string,
  another: () => string,
  event: Record<string, unknown>,
  lineup?: readonly { user_id: string }[],
  current: () => boolean = () => true,
): Promise<Made> {
  const make = (id: string) => createEvent({ ...event, id } as Parameters<typeof createEvent>[0]);
  const refused = (error: unknown): Made => ({ id: null, error: error || new Error('Event not created') });
  const id = idOf();
  const { data, error } = await make(id);
  if (data?.id) return { id: data.id, error: null, made: true };
  if ((error as { code?: string } | null)?.code !== '23505') return refused(error);
  if (!current()) return refused(new Error('A later try took over'));
  const { id: _id, band_id: _band, ...wanted } = event;
  const { data: found, error: upErr } = await supabase.from('events').update(wanted).eq('id', id).eq('status', 'tentative').select('id, updated_at');
  if (upErr) return refused(upErr);
  if (!current()) return refused(new Error('A later try took over'));
  if (!Array.isArray(found) || found.length === 0) {
    const next = await make(another());
    return next.data?.id ? { id: next.data.id, error: null, made: true } : refused(next.error);
  }
  noteOwnUpdate(id, (found[0] as { updated_at?: string | null }).updated_at);
  if (lineup) {
    const { data: rows, error: readErr } = await supabase.from('event_members').select('user_id').eq('event_id', id);
    if (readErr) return refused(readErr);
    if (!current()) return refused(new Error('A later try took over'));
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

/** Takes back a gig on hold made just now; one confirmed meanwhile stays. */
const takeBackEvent = async (id: string): Promise<unknown> => {
  try {
    const { error } = await supabase.from('events').delete().eq('id', id).eq('status', 'tentative');
    return error;
  } catch (error) {
    return error;
  }
};

/**
 * Takes back a gig on hold that an earlier try left behind. 'kept': someone started using it since
 * (confirmed or canceled, edited, a setlist, a to-do): it is theirs. 'unknown': not reached.
 */
async function takeBackLeftover(id: string): Promise<'gone' | 'absent' | 'kept' | 'unknown'> {
  const { data, error } = await supabase.from('events').select('id, status, setlist_id, created_at, updated_at').eq('id', id).maybeSingle();
  if (error) return 'unknown';
  if (!data) return 'absent';
  const gig = data as { status?: string | null; setlist_id?: string | null; created_at?: string | null; updated_at?: string | null };
  const edited = gig.updated_at !== gig.created_at && gig.updated_at !== ownUpdateOf(id);
  if (gig.status !== 'tentative' || gig.setlist_id || edited) return 'kept';
  const { data: todos, error: todoErr } = await supabase.from('rehearsal_tasks').select('id').eq('event_id', id).limit(1);
  if (todoErr) return 'unknown';
  if (Array.isArray(todos) && todos.length > 0) return 'kept';
  return (await takeBackEvent(id)) ? 'unknown' : 'gone';
}

/**
 * The quote's date is settled (`linked`: the gig holding it; not given: read from the quote): a gig
 * that an earlier try left behind with no reply goes. False: not reached, its id stays for the next time.
 */
export async function dropHoldEvent(quoteId: string, linked?: string | null): Promise<boolean> {
  const kept = keptHoldEventId(quoteId);
  if (!kept) return true;
  let holding = linked;
  if (holding === undefined) {
    const { data, error } = await supabase.from('quotes').select('converted_to_event_id').eq('id', quoteId).maybeSingle();
    if (error) return false;
    holding = (data as { converted_to_event_id?: string | null } | null)?.converted_to_event_id;
  }
  if (kept !== holding && (await takeBackLeftover(kept)) === 'unknown') return false;
  noteOwnUpdate(kept, null);
  forgetHoldEvent(quoteId);
  return true;
}

/**
 * At launch and on reconnect: the gigs left behind by quotes settled elsewhere (the client declined
 * on their page, the quote was deleted or got its gig on another device).
 */
export async function dropSettledHolds(): Promise<void> {
  const ids = quotesWithKeptEvent();
  if (ids.length === 0) return;
  const { data, error } = await supabase.from('quotes').select('id, status, converted_to_event_id').in('id', ids);
  if (error || !Array.isArray(data)) return;
  const quotes = new Map((data as { id: string; status?: string | null; converted_to_event_id?: string | null }[]).map((q) => [q.id, q]));
  for (const id of ids) {
    const q = quotes.get(id);
    const open = !!q && ['draft', 'sent', 'viewed', 'negotiating', 'accepted'].includes(String(q.status || '').toLowerCase());
    if (!open || q?.converted_to_event_id) await dropHoldEvent(id, q?.converted_to_event_id ?? null);
  }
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
    if (!error) clearLineupOwed(quoteId);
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
    if (lineupErr) {
      markLineupOwed(quoteId);
      return { miss: 'lineup', eventId };
    }
  }
  return { miss: null, eventId };
}

/** Bands with a new quote being saved, or its gig still on its way: nothing is taken back then. */
const saving = new Set<string>();
const making = new Map<string, Promise<unknown>>();
const takingBack = new Map<string, Promise<boolean>>();
/** The save that may still write, per band: a slower one before it stops (makeOrFind's `current`). */
const turns = new Map<string, object>();

/** The same between tabs: one new quote of a band is saved, or its leftover taken back, at a time. Without the Locks API: this tab only. */
const lockName = (bandId: string) => `bw-new-quote:${bandId}`;
const lockManager = (): LockManager | undefined => (typeof navigator === 'undefined' ? undefined : navigator.locks);
const releases = new Map<string, () => Promise<void>>();
const lockSave = (bandId: string, signal: AbortSignal): Promise<void> => {
  const locks = lockManager();
  if (!locks) return Promise.resolve();
  return new Promise<void>((got, failed) => {
    let release!: () => void;
    const until = new Promise<void>((r) => (release = r));
    const done: Promise<unknown> = locks.request(lockName(bandId), { signal }, () => {
      releases.set(bandId, async () => {
        release();
        await done.catch(() => {});
      });
      got();
      return until;
    });
    done.catch(failed);
  });
};
const unlockSave = async (bandId: string): Promise<void> => {
  const release = releases.get(bandId);
  releases.delete(bandId);
  await release?.();
};

/** True: a quote points at this gig; null: not known. */
const pointedAt = async (eventId: string): Promise<boolean | null> => {
  const { data, error } = await supabase.from('quotes').select('id').eq('converted_to_event_id', eventId).limit(1);
  return error ? null : Array.isArray(data) && data.length > 0;
};

/** A gig not there yet may still land for a while (the reply was lost, not the request). */
const LANDS_WITHIN_MS = 10 * 60_000;

async function takeBackNow(bandId: string): Promise<boolean> {
  const loose = looseHold(bandId);
  if (!loose) return false;
  // The quote may have been saved with its reply lost: its gig stays.
  const pointed = loose.quoteTried ? await pointedAt(loose.id) : false;
  if (pointed === null) return false;
  const end = pointed ? 'kept' : await takeBackLeftover(loose.id);
  if (end === 'unknown' || (end === 'absent' && Date.now() - loose.at < LANDS_WITHIN_MS)) return false;
  noteOwnUpdate(loose.id, null);
  forgetLooseHold(bandId, loose.id);
  return end === 'gone';
}

/** The gig on hold of a new quote that was never saved: taken back (true: gone). Not reached, or a save is running: next time. */
export function takeBackLooseHold(bandId: string): Promise<boolean> {
  const running = takingBack.get(bandId);
  if (running) return running;
  if (!looseHold(bandId) || saving.has(bandId) || making.has(bandId)) return Promise.resolve(false);
  const locks = lockManager();
  const run = Promise.resolve(locks ? locks.request(lockName(bandId), { ifAvailable: true }, (lock) => (lock ? takeBackNow(bandId) : false)) : takeBackNow(bandId))
    .catch(() => false)
    .finally(() => takingBack.delete(bandId));
  takingBack.set(bandId, run);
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
export async function holdNewQuoteDate(bandId: string, event: Record<string, unknown>, lineup: LineupRow[], waitMs = 4500): Promise<NewQuoteHold> {
  const giveUp = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      giveUp.abort();
      reject(new Error('offline_timeout'));
    }, waitMs);
  });
  tooLong.catch(() => {});
  try {
    await Promise.race([takingBack.get(bandId), tooLong]);
    await Promise.race([lockSave(bandId, giveUp.signal), tooLong]);
    // Left by a quote whose own save was sent: that quote may have it, so this one gets its own.
    if (looseHold(bandId)?.quoteTried) {
      await Promise.race([takeBackNow(bandId), tooLong]);
      if (looseHold(bandId)?.quoteTried) throw new Error('offline');
    }
  } catch {
    clearTimeout(timer);
    return { offline: true };
  }
  saving.add(bandId);
  const turn = {};
  turns.set(bandId, turn);
  const another = () => {
    const id = newLocalId();
    keepLooseHold(bandId, { id, at: Date.now() });
    return id;
  };
  let triedId = '';
  const run = makeOrFind(
    () => (triedId = looseHold(bandId)?.id ?? another()),
    () => (triedId = another()),
    event,
    lineup,
    () => turns.get(bandId) === turn,
  );
  making.set(bandId, run);
  const settled = run
    .catch((error): Made => ({ id: null, error }))
    .then((made) => {
      if (making.get(bandId) === run) making.delete(bandId);
      return made;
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
    // Still on its way: if it lands and no later try has it, it is taken back.
    void settled
      .then(async ({ id, made }) => {
        await takeBackLooseHold(bandId);
        if (made && id && looseHold(bandId)?.id !== id && (await pointedAt(id)) === false) await takeBackLeftover(id);
      })
      .catch(() => {});
    return { offline: true };
  } finally {
    clearTimeout(timer);
  }
}

/** The quote is about to be sent: from here a quote may point at its gig, whatever the reply. */
export const newQuoteSent = (bandId: string): void => {
  const loose = looseHold(bandId);
  if (loose) keepLooseHold(bandId, { ...loose, quoteTried: true });
};

/** The new quote's save is over. `saved`: with this gig on hold (null: none), or not saved at all (undefined). */
export async function settleNewQuoteHold(bandId: string, saved?: { triedId: string | null }): Promise<void> {
  saving.delete(bandId);
  turns.delete(bandId);
  if (saved?.triedId) {
    // Still owed (the date was not held): the quote keeps the id, and what this app wrote on it.
    if (!quotesWithKeptEvent().some((q) => keptHoldEventId(q) === saved.triedId)) noteOwnUpdate(saved.triedId, null);
    forgetLooseHold(bandId, saved.triedId);
  }
  await unlockSave(bandId);
  await takeBackLooseHold(bandId);
}
