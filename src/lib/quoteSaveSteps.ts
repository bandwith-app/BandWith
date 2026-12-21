/**
 * 12-20 #160: a new quote is saved in steps: the date on hold (a tentative
 * event), its lineup, then the quote. "Quote saved" says only what was
 * saved: a date that is not held, or a lineup not added to it, is named, with
 * Try again (which redoes only that step).
 */
import { supabase } from '@/lib/supabase';
import { createEvent } from '@/lib/services/events';
import { saveEventLineup, type LineupRow } from '@/lib/services/eventMemberMoney';
import { clearLineupOwed, clearQuoteHoldFailed, forgetHoldTry, holdTries, keepHoldTry, lineupOwed, markLineupOwed, type HoldTry } from '@/lib/quoteHoldFailed';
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

type Row = Record<string, unknown>;
const who = (lineup?: readonly { user_id: string }[]): string[] => (lineup ?? []).map((r) => r.user_id);

// ------------------------------------------------------------------ a gig on hold being made

/** The gigs this tab is making: not to be taken back yet. */
const busy = new Set<string>();
/** Every gig this tab made, over or not. */
const here = new Set<string>();

/** The same for the other tabs (they share what is kept on the device). Without the Locks API: this tab only. */
const lockManager = (): LockManager | undefined => (typeof navigator === 'undefined' ? undefined : navigator.locks);
const lockName = (eventId: string) => `bw-quote-hold:${eventId}`;
/** Held until the returned function is called. */
const lock = (eventId: string): Promise<() => void> => {
  const locks = lockManager();
  if (!locks) return Promise.resolve(() => {});
  return new Promise((got) => {
    locks
      .request(lockName(eventId), () => new Promise<void>((release) => got(() => release())))
      .catch(() => got(() => {}));
  });
};

interface Making {
  id: string;
  made: Promise<{ id: string | null; error: unknown }>;
  /** Nothing more is done with it here: once the server has answered, it may be taken back. */
  end: () => Promise<void>;
}

/** Makes a gig on hold. Its id is kept first: a lost reply never leaves one that nobody knows of. */
async function makeHold(event: Row, lineup?: readonly { user_id: string }[]): Promise<Making> {
  const id = newLocalId();
  busy.add(id);
  here.add(id);
  const release = await lock(id);
  keepHoldTry(id, who(lineup));
  const made = createEvent({ ...event, id } as Parameters<typeof createEvent>[0]).then(
    ({ data, error }) => (data?.id ? { id: data.id, error: null } : { id: null, error: error || new Error('Event not created') }),
    (error: unknown) => ({ id: null, error }),
  );
  return {
    id,
    made,
    end: async () => {
      await made;
      busy.delete(id);
      release();
    },
  };
}

// ------------------------------------------------------------------ the gigs no quote came for

/** A gig not there may still land for a while: the reply was lost, maybe not the request. */
const LANDS_WITHIN_MS = 10 * 60_000;

/**
 * Takes one off the calendar. 'done': nothing left to do (gone, a quote's date, or someone started using it: confirmed or
 * canceled, edited, a setlist, a to-do, a musician added: then it is theirs). 'later': not reached, or not there yet.
 * `limit.over`: it took too long, and what was read may no longer be so: nothing is deleted.
 */
async function takeBack(id: string, kept: HoldTry, limit: { over: boolean }): Promise<'gone' | 'done' | 'later'> {
  // Any quote: the one it was made for (saved with its reply lost), or one made from the calendar since.
  const quotes = await supabase.from('quotes').select('id').eq('converted_to_event_id', id).limit(1);
  if (quotes.error) return 'later';
  if (Array.isArray(quotes.data) && quotes.data.length > 0) return 'done';
  const { data, error } = await supabase.from('events').select('id, status, setlist_id, created_by, created_at, updated_at').eq('id', id).maybeSingle();
  if (error) return 'later';
  if (!data) return Date.now() - kept.at < LANDS_WITHIN_MS ? 'later' : 'done';
  const gig = data as { status?: string | null; setlist_id?: string | null; created_by?: string | null; created_at?: string | null; updated_at?: string | null };
  if (gig.status !== 'tentative' || gig.setlist_id || gig.updated_at !== gig.created_at) return 'done';
  const todos = await supabase.from('rehearsal_tasks').select('id').eq('event_id', id).limit(1);
  if (todos.error) return 'later';
  if (Array.isArray(todos.data) && todos.data.length > 0) return 'done';
  const members = await supabase.from('event_members').select('user_id').eq('event_id', id);
  if (members.error) return 'later';
  const ours = new Set([...kept.who, gig.created_by]);
  if (((members.data || []) as { user_id: string }[]).some((m) => !ours.has(m.user_id))) return 'done';
  if (limit.over) return 'later';
  const { error: delErr } = await supabase.from('events').delete().eq('id', id).eq('status', 'tentative');
  return delErr ? 'later' : 'gone';
}

/** `work`, or `late` when it takes longer than `ms` (it goes on by itself). */
const within = <R,>(work: Promise<R>, ms: number, late: R): Promise<R> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<R>((done) => { timer = setTimeout(() => done(late), ms); })]).finally(() => clearTimeout(timer));
};

/** A request that never answers doesn't keep the next sweeps waiting. */
const SWEEP_LIMIT_MS = 8_000;
/** Without the Locks API another tab can't say it is still making its gig: a new one is left alone. */
const OTHER_TAB_MS = 60_000;

async function sweepNow(): Promise<boolean> {
  const ends = await Promise.all(
    holdTries().map(async ([id, kept]) => {
      if (busy.has(id)) return 'later';
      const one = async () => {
        const limit = { over: false };
        const end = await within(takeBack(id, kept, limit).catch(() => 'later' as const), SWEEP_LIMIT_MS, 'later' as const);
        limit.over = true;
        if (end !== 'later') forgetHoldTry(id);
        return end;
      };
      const locks = lockManager();
      if (!locks) return !here.has(id) && Date.now() - kept.at < OTHER_TAB_MS ? 'later' : one();
      // Not free: another tab is making it.
      return locks.request(lockName(id), { ifAvailable: true }, (free) => (free ? one() : 'later'));
    }),
  );
  return ends.includes('gone');
}

let sweeping: Promise<boolean> = Promise.resolve(false);
let waiting: Promise<boolean> | null = null;
/**
 * Takes the gigs on hold that no quote came for off the calendar (true: at least one went): after
 * every save, at launch and on reconnect. Never throws; what it can't reach waits for the next time.
 */
export const sweepHolds = (): Promise<boolean> => {
  // One at a time; those asked for before the next one starts are that one.
  waiting ??= sweeping = sweeping
    .then(() => {
      waiting = null;
      return sweepNow();
    })
    .catch(() => false);
  return waiting;
};

/**
 * The same for a step the person is waiting for: a moment at most, then it goes on. A gig left
 * behind is then on the calendar next to the new one until the sweep gets to it; never a save that
 * waits for it.
 */
export const sweepHoldsBriefly = async (ms = 1_000): Promise<void> => {
  await within(sweepHolds(), ms, false);
};

// ------------------------------------------------------------------ a saved quote's date

/**
 * Points the quote at the gig holding its date, only if no gig holds it yet (two ways to hold it,
 * Try again and the next save, may run at once). `eventId`: the gig the quote points at in the end;
 * null when it could not be linked, or that is not known (`error`: why).
 */
async function linkHold(quoteId: string, eventId: string): Promise<{ eventId: string | null; error: unknown; unknown?: boolean }> {
  // .select(): a write that RLS or a deleted quote turned into a no-op returns no error and no row: not "Date held".
  const { data: linked, error } = await supabase
    .from('quotes')
    .update({ converted_to_event_id: eventId })
    .eq('id', quoteId)
    .is('converted_to_event_id', null)
    .select('id');
  if (!error && Array.isArray(linked) && linked.length > 0) return { eventId, error: null };
  const { data: now, error: readErr } = await supabase.from('quotes').select('converted_to_event_id').eq('id', quoteId).maybeSingle();
  if (readErr) return { eventId: null, error: error || readErr, unknown: true };
  const holding = (now as { converted_to_event_id?: string | null } | null)?.converted_to_event_id ?? null;
  return { eventId: holding, error: holding ? null : error };
}

/**
 * Holds a saved quote's date: the gig, then the quote pointed at it. `eventId`: the gig holding it
 * (null: none); `mine`: made here, so its lineup is still to be added.
 */
export async function holdSavedQuote(quoteId: string, event: Row, lineup?: readonly { user_id: string }[]): Promise<{ eventId: string | null; mine: boolean; error: unknown }> {
  // The gig of an earlier try goes first, or the date would be on the calendar twice.
  await sweepHoldsBriefly();
  const making = await makeHold(event, lineup);
  try {
    const { id, error } = await making.made;
    if (!id) return { eventId: null, mine: false, error };
    const link = await linkHold(quoteId, id);
    // Not known whether the quote has it: if it does, its lineup is still to be added.
    if (!link.eventId && link.unknown && lineup?.length) markLineupOwed(quoteId);
    if (link.eventId === id) forgetHoldTry(making.id);
    return { eventId: link.eventId, error: link.error, mine: link.eventId === id };
  } finally {
    await making.end();
    await sweepHoldsBriefly();
  }
}

/**
 * Try again: the step that did not go through. 'date': the hold is created,
 * its lineup added and the quote pointed at it; 'lineup': the lineup only.
 * Returns what is still missing (null: all done) and the hold's id.
 */
export async function retryQuoteHold(
  quoteId: string,
  miss: Exclude<QuoteHoldMiss, null>,
  hold: { event: Row; lineup: LineupRow[]; eventId?: string | null },
): Promise<{ miss: QuoteHoldMiss; eventId: string | null }> {
  if (miss === 'lineup' && hold.eventId) {
    const { error } = await saveEventLineup(hold.eventId, hold.lineup);
    if (!error) clearLineupOwed(quoteId);
    return { miss: error ? 'lineup' : null, eventId: hold.eventId };
  }
  const { eventId, mine } = await holdSavedQuote(quoteId, hold.event, hold.lineup);
  if (!eventId) return { miss: 'date', eventId: null };
  // Held: the next save has nothing left to hold (a gig the user removes later never comes back).
  clearQuoteHoldFailed(quoteId);
  // Held meanwhile by the quote's own save, with its lineup (unless that is still owed).
  if (hold.lineup.length === 0 || (!mine && !lineupOwed(quoteId))) return { miss: null, eventId };
  const { error: lineupErr } = await saveEventLineup(eventId, hold.lineup);
  if (lineupErr) markLineupOwed(quoteId);
  else clearLineupOwed(quoteId);
  return { miss: lineupErr ? 'lineup' : null, eventId };
}

// ------------------------------------------------------------------ a new quote's date

export type NewQuoteHold =
  /**
   * `miss`: what did not go through; the quote is saved all the same and says it.
   * `settle`: to be called once the quote's own save is over (true: saved with this gig).
   */
  | { offline?: false; eventId: string | null; miss: QuoteHoldMiss; settle: (saved: boolean) => Promise<void> }
  /** No answer: a quote needs a connection, so nothing is saved. */
  | { offline: true };

/** The date of a new quote on hold, before the quote is saved. */
export async function holdNewQuoteDate(event: Row, lineup: LineupRow[], waitMs = 4500): Promise<NewQuoteHold> {
  // The gig of an earlier try goes first, or the date would be on the calendar twice. Not part of
  // the wait below: whether the save can go on is only up to the save.
  await sweepHoldsBriefly();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('offline_timeout')), waitMs);
  });
  tooLong.catch(() => {});
  let making: Making | null = null;
  const settle = async (saved: boolean) => {
    if (!making) return;
    if (saved) forgetHoldTry(making.id);
    await making.end();
    await sweepHolds();
  };
  try {
    making = await makeHold(event, lineup);
    const { id, error } = await Promise.race([making.made, tooLong]);
    if (!id) {
      if (isOfflineError(error)) throw error;
      console.warn('[quotes] the date was not held:', error);
      return { eventId: null, miss: 'date', settle: () => settle(false) };
    }
    if (lineup.length === 0) return { eventId: id, miss: null, settle };
    const { error: lineupErr } = await saveEventLineup(id, lineup);
    if (lineupErr) console.warn('[quotes] the lineup was not added to the date:', lineupErr);
    return { eventId: id, miss: lineupErr ? 'lineup' : null, settle };
  } catch (err) {
    // If it lands later, it is taken back then.
    void settle(false);
    if (isOfflineError(err)) return { offline: true };
    return { eventId: null, miss: 'date', settle: async () => {} };
  } finally {
    clearTimeout(timer);
  }
}
