/**
 * Review 12-20 (3) M3: a quote whose date could not be held (the gig on hold was not made) is
 * remembered per quote in sessionStorage, so its next save tries again even after Quotes was
 * closed and opened. Session-only, not durable: it is lost when the app is closed.
 * Review (4) M2: set ONLY for a failed creation (a new quote saved without its gig, or a
 * holdQuoteDate error), never for a failed sync of an event that exists. Cleared once the date
 * is held, when there is nothing to hold, and when the quote is deleted.
 */
const key = (quoteId: string) => `bw:quote-hold-failed:${quoteId}`;

export const markQuoteHoldFailed = (quoteId: string | null | undefined): void => {
  if (!quoteId) return;
  try { sessionStorage.setItem(key(quoteId), '1'); } catch { /* storage unavailable */ }
};

export const clearQuoteHoldFailed = (quoteId: string | null | undefined): void => {
  if (!quoteId) return;
  try { sessionStorage.removeItem(key(quoteId)); } catch { /* storage unavailable */ }
};

export const quoteHoldFailed = (quoteId: string | null | undefined): boolean => {
  if (!quoteId) return false;
  try { return sessionStorage.getItem(key(quoteId)) === '1'; } catch { return false; }
};

/**
 * Review (4) M3: a dated quote saved without its gig on hold (the event was not made) is
 * remembered, so its next save holds the date. Returns true when it marked.
 */
export const markHoldIfEventMissing = (
  quoteId: string | null | undefined,
  state: { createdEventId?: string | null; quoteEventId?: string | null; eventDate?: string | null },
): boolean => {
  if (state.createdEventId || state.quoteEventId || !state.eventDate) return false;
  markQuoteHoldFailed(quoteId);
  return !!quoteId;
};
