import { newLocalId } from '@/lib/sessionUser';

/**
 * What a quote's date on hold still owes, on this device: one entry per account
 * (`bw:quote-hold:<user id>`, ids and flags only). Kept on sign-out, as a gig left behind would
 * otherwise stay on the band's calendar for good; erased with the account.
 *
 * - `failed`: review 12-20 (3) M3. The date could not be held (the gig was not made), so the quote's
 *   next save tries again even after Quotes, or the app, was closed and opened. Review (4) M2: set
 *   ONLY for a failed creation, never for a failed sync of an event that exists. Cleared once the
 *   date is held, when there is nothing to hold, and when the quote is deleted.
 * - `event`: the id of the gig that was being made: its insert may have reached the server with the
 *   reply lost, so the next try makes the same gig, never a second one. Kept until that gig holds
 *   the date or is taken back (quoteSaveSteps' dropHoldEvent), whatever happens to `failed`.
 * - `lineup`: the date is held, but the quote's musicians could not be put on the gig.
 */
interface QuoteHold {
  failed?: boolean;
  event?: string;
  lineup?: boolean;
}

/**
 * A new quote has no id until it is saved, and its gig on hold is made first. The gig's id is kept
 * per band from before it is made until the quote points at it: the next try makes that same gig,
 * and one that no quote came for is taken back (quoteSaveSteps).
 * `quoteTried`: the quote's own save was sent, so a quote may point at it already. `at`: when it was started.
 */
export interface LooseHold {
  id: string;
  at: number;
  quoteTried?: boolean;
}

interface Kept {
  quotes: Record<string, QuoteHold>;
  loose: Record<string, LooseHold>;
  /** The last change this app made itself to a gig it found again: not someone starting to use it. */
  ownUpdate: Record<string, string>;
}

export const QUOTE_HOLD_PREFIX = 'bw:quote-hold:';
let owner = 'me';
/** The account signed in: what is kept is only its own. */
export const setQuoteHoldOwner = (userId: string): void => {
  owner = userId;
};
const key = () => `${QUOTE_HOLD_PREFIX}${owner}`;

const read = (): Kept => {
  try {
    const kept = JSON.parse(localStorage.getItem(key()) || '{}') as Partial<Kept> | null;
    return { quotes: kept?.quotes ?? {}, loose: kept?.loose ?? {}, ownUpdate: kept?.ownUpdate ?? {} };
  } catch {
    return { quotes: {}, loose: {}, ownUpdate: {} };
  }
};
const change = (edit: (kept: Kept) => void): void => {
  try {
    const kept = read();
    edit(kept);
    const empty = [kept.quotes, kept.loose, kept.ownUpdate].every((part) => Object.keys(part).length === 0);
    if (empty) localStorage.removeItem(key());
    else localStorage.setItem(key(), JSON.stringify(kept));
  } catch {
    /* storage unavailable */
  }
};
const setQuote = (quoteId: string, patch: QuoteHold): void =>
  change((kept) => {
    const next = Object.fromEntries(Object.entries({ ...kept.quotes[quoteId], ...patch }).filter(([, v]) => v)) as QuoteHold;
    if (Object.keys(next).length > 0) kept.quotes[quoteId] = next;
    else delete kept.quotes[quoteId];
  });

export const markQuoteHoldFailed = (quoteId: string | null | undefined, eventId?: string | null): void => {
  if (quoteId) setQuote(quoteId, { failed: true, ...(eventId ? { event: eventId } : {}) });
};

export const clearQuoteHoldFailed = (quoteId: string | null | undefined): void => {
  if (quoteId) setQuote(quoteId, { failed: false });
};

export const quoteHoldFailed = (quoteId: string | null | undefined): boolean => !!quoteId && !!read().quotes[quoteId]?.failed;

/** The gig of a try that didn't finish (null: none). */
export const keptHoldEventId = (quoteId: string): string | null => read().quotes[quoteId]?.event ?? null;

/** Every quote with one. */
export const quotesWithKeptEvent = (): string[] => Object.entries(read().quotes).flatMap(([id, q]) => (q.event ? [id] : []));

export const forgetHoldEvent = (quoteId: string): void => setQuote(quoteId, { event: undefined });

/** The id for the gig that holds this quote's date: the one of a try that didn't finish, or a new one, kept until the date is held. */
export const holdEventId = (quoteId: string): string => {
  const kept = keptHoldEventId(quoteId);
  if (kept) return kept;
  const id = newLocalId();
  setQuote(quoteId, { event: id });
  return id;
};

export const markLineupOwed = (quoteId: string): void => setQuote(quoteId, { lineup: true });
export const clearLineupOwed = (quoteId: string): void => setQuote(quoteId, { lineup: false });
export const lineupOwed = (quoteId: string): boolean => !!read().quotes[quoteId]?.lineup;

/**
 * Review (4) M3: a dated quote saved without its gig on hold (the event was not made) is
 * remembered, so its next save holds the date. Returns true when it marked.
 */
export const markHoldIfEventMissing = (
  quoteId: string | null | undefined,
  state: { createdEventId?: string | null; quoteEventId?: string | null; eventDate?: string | null; triedEventId?: string | null },
): boolean => {
  if (state.createdEventId || state.quoteEventId || !state.eventDate) return false;
  markQuoteHoldFailed(quoteId, state.triedEventId);
  return !!quoteId;
};

export const looseHold = (bandId: string): LooseHold | null => read().loose[bandId] ?? null;
export const keepLooseHold = (bandId: string, hold: LooseHold): void =>
  change((kept) => {
    kept.loose[bandId] = hold;
  });
/** Only while it is still that gig: a later save may have started its own. */
export const forgetLooseHold = (bandId: string, id: string): void =>
  change((kept) => {
    if (kept.loose[bandId]?.id === id) delete kept.loose[bandId];
  });

export const noteOwnUpdate = (eventId: string, updatedAt: string | null | undefined): void =>
  change((kept) => {
    if (updatedAt) kept.ownUpdate[eventId] = updatedAt;
    else delete kept.ownUpdate[eventId];
  });
export const ownUpdateOf = (eventId: string): string | undefined => read().ownUpdate[eventId];
