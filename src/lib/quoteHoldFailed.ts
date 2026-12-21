/**
 * Review 12-20 (3) M3: a quote whose date could not be held (the gig on hold was not made, or
 * not kept in step) is remembered for the session, per quote, so its next save tries again even
 * after Quotes was closed and opened. Cleared once the date is held or the quote has its event.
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
