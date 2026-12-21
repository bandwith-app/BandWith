import { newLocalId } from '@/lib/sessionUser';

/**
 * Review 12-20 (3) M3: a quote whose date could not be held (the gig on hold was not made) is
 * remembered per quote on this device, so its next save tries again even after Quotes, or the app,
 * was closed and opened.
 * Review (4) M2: set ONLY for a failed creation (a new quote saved without its gig, or a
 * holdQuoteDate error), never for a failed sync of an event that exists. Cleared once the date
 * is held, when there is nothing to hold, and when the quote is deleted.
 *
 * Next to it, the id of the gig that was being made: its insert may have reached the server with
 * the reply lost, so the next try makes the same gig, never a second one. It is kept until that gig
 * holds the date or is taken back (quoteSaveSteps' dropHoldEvent), whatever happens to the flag.
 */
const key = (quoteId: string) => `bw:quote-hold-failed:${quoteId}`;
const eventKey = (quoteId: string) => `bw:quote-hold-event:${quoteId}`;

export const markQuoteHoldFailed = (quoteId: string | null | undefined, eventId?: string | null): void => {
  if (!quoteId) return;
  try {
    localStorage.setItem(key(quoteId), '1');
    if (eventId) localStorage.setItem(eventKey(quoteId), eventId);
  } catch { /* storage unavailable */ }
};

export const clearQuoteHoldFailed = (quoteId: string | null | undefined): void => {
  if (!quoteId) return;
  try { localStorage.removeItem(key(quoteId)); } catch { /* storage unavailable */ }
};

/** The gig of a try that didn't finish (null: none). */
export const keptHoldEventId = (quoteId: string): string | null => {
  try { return localStorage.getItem(eventKey(quoteId)); } catch { return null; }
};

export const forgetHoldEvent = (quoteId: string): void => {
  try { localStorage.removeItem(eventKey(quoteId)); } catch { /* storage unavailable */ }
};

/** The id for the gig that holds this quote's date: the one of a try that didn't finish, or a new one, kept until the date is held. */
export const holdEventId = (quoteId: string): string => {
  try {
    const kept = localStorage.getItem(eventKey(quoteId));
    if (kept) return kept;
    const id = newLocalId();
    localStorage.setItem(eventKey(quoteId), id);
    return id;
  } catch {
    return newLocalId();
  }
};

export const quoteHoldFailed = (quoteId: string | null | undefined): boolean => {
  if (!quoteId) return false;
  try { return localStorage.getItem(key(quoteId)) === '1'; } catch { return false; }
};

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

/**
 * A new quote has no id until it is saved, and its gig on hold is made first. The gig's id is kept
 * per account and band (`scope`) from before it is made until the quote points at it: the next try
 * makes that same gig, and one that no quote came for is taken back (quoteSaveSteps).
 * `quoteTried`: the quote's own save was sent, so a quote may point at it already.
 */
export interface LooseHold {
  id: string;
  quoteTried?: boolean;
}
const looseKey = (scope: string) => `bw:quote-loose-hold:${scope}`;

export const looseHold = (scope: string): LooseHold | null => {
  try {
    const kept = JSON.parse(localStorage.getItem(looseKey(scope)) || 'null') as LooseHold | null;
    return kept && typeof kept.id === 'string' ? kept : null;
  } catch {
    return null;
  }
};

export const keepLooseHold = (scope: string, hold: LooseHold): void => {
  try { localStorage.setItem(looseKey(scope), JSON.stringify(hold)); } catch { /* storage unavailable */ }
};

/** Only while it is still that gig: a later save may have started its own. */
export const forgetLooseHold = (scope: string, id: string): void => {
  try { if (looseHold(scope)?.id === id) localStorage.removeItem(looseKey(scope)); } catch { /* storage unavailable */ }
};
